#![no_std]
//! Octoul construction credit: disbursements unlocked by sealed approvals.
//!
//! A bank (senior) and an investor pool (junior) fund a construction loan for a developer.
//! Money only leaves the credit when:
//!
//! 1. a progress billing (acta) of the project was verified with a FairPrice proof, approved and
//!    paid in the `invoices` contract (status `Paid`, sealed by the supervisor), and
//! 2. the developer holds a valid presales covenant: a Groth16 proof that presales registered by
//!    the trust company (fiducia) cover at least `coverage_bps` of the loan, without revealing any
//!    unit's price. A new presales commitment invalidates the covenant until it is proven again.
//!
//! Each disbursement reimburses the developer for the approved acta, drawn 70/30 (configurable)
//! from the senior and junior tranches. Repayments (from unit sales) follow a senior-first
//! waterfall: senior interest, senior principal, junior interest, junior principal.
//!
//! Amounts are USDC (7 decimals). The loan is stated in COP and converted with a fixed rate;
//! `scale_div` lets a testnet demo move 1/scale_div of real amounts (1 in production).

use soroban_sdk::{
    contract, contractclient, contracterror, contractevent, contractimpl, contracttype,
    crypto::bls12_381::{
        Bls12381Fr as Fr, Bls12381G1Affine as G1Affine, Bls12381G2Affine as G2Affine,
    },
    token, Address, BytesN, Env, Vec, U256,
};

mod invoices {
    soroban_sdk::contractimport!(file = "../invoices/target/wasm32v1-none/release/invoices.wasm");
}

const USDC_UNIT: u128 = 10_000_000;
const RATE_SCALE: u128 = 100;
const BPS: u128 = 10_000;
const YEAR_SECONDS: u128 = 31_536_000;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    UnknownCredit = 1,
    CreditExists = 2,
    InvalidTerms = 3,
    NotAFunder = 4,
    OverCommitment = 5,
    NoPresalesRoot = 6,
    InvalidCovenantProof = 7,
    CovenantNotMet = 8,
    ActaNotApproved = 9,
    AlreadyDisbursed = 10,
    InsufficientFunds = 11,
    NothingOwed = 12,
    Closed = 13,
}

#[derive(Clone)]
#[contracttype]
pub struct Proof {
    pub a: G1Affine,
    pub b: G2Affine,
    pub c: G1Affine,
}

#[derive(Clone, Debug, Eq, PartialEq)]
#[contracttype]
pub struct Terms {
    pub developer: Address,
    pub bank: Address,
    /// Junior tranche funder (the investor pool).
    pub pool: Address,
    pub fiduciary: Address,
    /// Loan principal in COP (full scale).
    pub loan_cop: u64,
    /// COP cents per USD.
    pub rate: u64,
    /// Senior share of the loan, in basis points (7000 = 70 %).
    pub senior_bps: u32,
    /// Annual simple interest, in basis points.
    pub senior_rate_bps: u32,
    pub junior_rate_bps: u32,
    /// Minimum presales coverage of the loan, in basis points (6000 = 60 %).
    pub coverage_bps: u32,
    /// Testnet scale: amounts move at 1/scale_div (1 in production).
    pub scale_div: u32,
}

#[derive(Clone, Debug, Eq, PartialEq)]
#[contracttype]
pub struct Tranche {
    pub commitment: i128,
    pub funded: i128,
    /// Principal disbursed and not yet repaid.
    pub outstanding: i128,
    /// Interest accrued and not yet paid.
    pub interest_due: i128,
    pub repaid_principal: i128,
    pub paid_interest: i128,
}

#[derive(Clone, Debug, Eq, PartialEq)]
#[contracttype]
pub struct Credit {
    pub terms: Terms,
    pub senior: Tranche,
    pub junior: Tranche,
    pub presales_root: Option<U256>,
    pub covenant_ok: bool,
    pub covenant_ledger: u32,
    pub disbursed: i128,
    pub last_accrual: u64,
    pub closed: bool,
}

#[derive(Clone, Debug, Eq, PartialEq)]
#[contracttype]
pub struct Disbursement {
    pub milestone_id: u32,
    pub amount: i128,
    pub senior: i128,
    pub junior: i128,
    pub ledger: u32,
    pub timestamp: u64,
}

#[derive(Clone)]
#[contracttype]
enum DataKey {
    Admin,
    Invoices,
    CovenantVerifier,
    Token,
    Credit(u32),
    Disbursements(u32),
    Disbursed(u32, u32),
}

#[contractevent]
pub struct CovenantProven {
    #[topic]
    pub credit_id: u32,
    pub presales_root: U256,
}

#[contractevent]
pub struct Disbursed {
    #[topic]
    pub credit_id: u32,
    #[topic]
    pub milestone_id: u32,
    pub amount: i128,
    pub senior: i128,
    pub junior: i128,
}

#[contractevent]
pub struct Repaid {
    #[topic]
    pub credit_id: u32,
    pub senior_interest: i128,
    pub senior_principal: i128,
    pub junior_interest: i128,
    pub junior_principal: i128,
}

#[contractclient(name = "CovenantVerifierClient")]
pub trait CovenantVerifierInterface {
    fn verify_proof_embedded(env: Env, proof: Proof, pub_signals: Vec<Fr>) -> bool;
}

fn fr(env: &Env, value: u128) -> Fr {
    Fr::from_u256(U256::from_u128(env, value))
}

fn empty_tranche(commitment: i128) -> Tranche {
    Tranche { commitment, funded: 0, outstanding: 0, interest_due: 0, repaid_principal: 0, paid_interest: 0 }
}

/// Loan principal in USDC at testnet scale.
pub fn loan_usdc(t: &Terms) -> i128 {
    (t.loan_cop as u128 * USDC_UNIT * RATE_SCALE / t.rate as u128 / t.scale_div as u128) as i128
}

#[contract]
pub struct CreditContract;

#[contractimpl]
impl CreditContract {
    pub fn __constructor(env: Env, admin: Address, invoices: Address, covenant_verifier: Address, token: Address) {
        let s = env.storage().instance();
        s.set(&DataKey::Admin, &admin);
        s.set(&DataKey::Invoices, &invoices);
        s.set(&DataKey::CovenantVerifier, &covenant_verifier);
        s.set(&DataKey::Token, &token);
    }

    pub fn upgrade(env: Env, new_wasm_hash: BytesN<32>) {
        let admin: Address = env.storage().instance().get(&DataKey::Admin).unwrap();
        admin.require_auth();
        env.deployer().update_current_contract_wasm(new_wasm_hash);
    }

    /// The bank opens the credit with its terms.
    pub fn create_credit(env: Env, credit_id: u32, terms: Terms) -> Result<i128, Error> {
        terms.bank.require_auth();
        if env.storage().persistent().has(&DataKey::Credit(credit_id)) {
            return Err(Error::CreditExists);
        }
        if terms.loan_cop == 0
            || terms.rate == 0
            || terms.scale_div == 0
            || terms.senior_bps > 10_000
            || terms.coverage_bps > 10_000
        {
            return Err(Error::InvalidTerms);
        }
        let total = loan_usdc(&terms);
        let senior = total * terms.senior_bps as i128 / BPS as i128;
        let credit = Credit {
            terms,
            senior: empty_tranche(senior),
            junior: empty_tranche(total - senior),
            presales_root: None,
            covenant_ok: false,
            covenant_ledger: 0,
            disbursed: 0,
            last_accrual: env.ledger().timestamp(),
            closed: false,
        };
        Self::save(&env, credit_id, &credit);
        Ok(total)
    }

    /// Bank funds the senior tranche, the pool funds the junior tranche.
    pub fn fund(env: Env, credit_id: u32, from: Address, amount: i128) -> Result<(), Error> {
        from.require_auth();
        let mut c = Self::load(&env, credit_id)?;
        if c.closed {
            return Err(Error::Closed);
        }
        let tranche = if from == c.terms.bank {
            &mut c.senior
        } else if from == c.terms.pool {
            &mut c.junior
        } else {
            return Err(Error::NotAFunder);
        };
        if amount <= 0 || tranche.funded + amount > tranche.commitment {
            return Err(Error::OverCommitment);
        }
        tranche.funded += amount;
        Self::token(&env).transfer(&from, &env.current_contract_address(), &amount);
        Self::save(&env, credit_id, &c);
        Ok(())
    }

    /// The trust company registers the commitment to the current presales. The covenant must be
    /// proven again against it before the next disbursement.
    pub fn set_presales_root(env: Env, credit_id: u32, root: U256) -> Result<(), Error> {
        let mut c = Self::load(&env, credit_id)?;
        c.terms.fiduciary.require_auth();
        c.presales_root = Some(root);
        c.covenant_ok = false;
        Self::save(&env, credit_id, &c);
        Ok(())
    }

    /// The developer proves presales coverage without revealing unit prices.
    /// Public signals, in circuit order: presalesRoot, loanAmount, coverageBps, creditId.
    pub fn prove_covenant(env: Env, credit_id: u32, proof: Proof) -> Result<(), Error> {
        let mut c = Self::load(&env, credit_id)?;
        c.terms.developer.require_auth();
        let root = c.presales_root.clone().ok_or(Error::NoPresalesRoot)?;
        let mut signals = Vec::new(&env);
        signals.push_back(Fr::from_u256(root.clone()));
        signals.push_back(fr(&env, c.terms.loan_cop as u128));
        signals.push_back(fr(&env, c.terms.coverage_bps as u128));
        signals.push_back(fr(&env, credit_id as u128));
        let verifier: Address = env.storage().instance().get(&DataKey::CovenantVerifier).unwrap();
        if !CovenantVerifierClient::new(&env, &verifier).verify_proof_embedded(&proof, &signals) {
            return Err(Error::InvalidCovenantProof);
        }
        c.covenant_ok = true;
        c.covenant_ledger = env.ledger().sequence();
        Self::save(&env, credit_id, &c);
        CovenantProven { credit_id, presales_root: root }.publish(&env);
        Ok(())
    }

    /// Releases the disbursement for an acta that was approved and paid in `invoices`.
    /// Anyone can trigger it: the conditions are all on chain.
    pub fn disburse(env: Env, credit_id: u32, milestone_id: u32) -> Result<i128, Error> {
        let mut c = Self::load(&env, credit_id)?;
        if c.closed {
            return Err(Error::Closed);
        }
        if !c.covenant_ok {
            return Err(Error::CovenantNotMet);
        }
        if env.storage().persistent().has(&DataKey::Disbursed(credit_id, milestone_id)) {
            return Err(Error::AlreadyDisbursed);
        }
        let inv_addr: Address = env.storage().instance().get(&DataKey::Invoices).unwrap();
        let inv = invoices::Client::new(&env, &inv_addr);
        let m = inv.milestone(&milestone_id).ok_or(Error::ActaNotApproved)?;
        if m.status != invoices::Status::Paid {
            return Err(Error::ActaNotApproved);
        }
        let paid = inv.invoice(&milestone_id).ok_or(Error::ActaNotApproved)?.paid;

        Self::accrue(&env, &mut c);
        let amount = paid / c.terms.scale_div as i128;
        let senior = amount * c.terms.senior_bps as i128 / BPS as i128;
        let junior = amount - senior;
        if c.senior.funded - c.senior.outstanding - c.senior.repaid_principal < senior
            || c.junior.funded - c.junior.outstanding - c.junior.repaid_principal < junior
        {
            return Err(Error::InsufficientFunds);
        }
        c.senior.outstanding += senior;
        c.junior.outstanding += junior;
        c.disbursed += amount;
        Self::token(&env).transfer(&env.current_contract_address(), &c.terms.developer, &amount);

        let d = Disbursement {
            milestone_id,
            amount,
            senior,
            junior,
            ledger: env.ledger().sequence(),
            timestamp: env.ledger().timestamp(),
        };
        let key = DataKey::Disbursements(credit_id);
        let mut list: Vec<Disbursement> = env.storage().persistent().get(&key).unwrap_or(Vec::new(&env));
        list.push_back(d);
        env.storage().persistent().set(&key, &list);
        env.storage().persistent().set(&DataKey::Disbursed(credit_id, milestone_id), &true);
        Self::save(&env, credit_id, &c);
        Disbursed { credit_id, milestone_id, amount, senior, junior }.publish(&env);
        Ok(amount)
    }

    /// The developer repays from sales. Senior first: interest, principal; then junior.
    /// Only what is owed is taken. Returns the amount actually paid.
    pub fn repay(env: Env, credit_id: u32, amount: i128) -> Result<i128, Error> {
        let mut c = Self::load(&env, credit_id)?;
        c.terms.developer.require_auth();
        Self::accrue(&env, &mut c);
        let mut left = amount;
        let si = left.min(c.senior.interest_due);
        left -= si;
        let sp = left.min(c.senior.outstanding);
        left -= sp;
        let ji = left.min(c.junior.interest_due);
        left -= ji;
        let jp = left.min(c.junior.outstanding);
        let total = si + sp + ji + jp;
        if total <= 0 {
            return Err(Error::NothingOwed);
        }
        c.senior.interest_due -= si;
        c.senior.paid_interest += si;
        c.senior.outstanding -= sp;
        c.senior.repaid_principal += sp;
        c.junior.interest_due -= ji;
        c.junior.paid_interest += ji;
        c.junior.outstanding -= jp;
        c.junior.repaid_principal += jp;
        let token = Self::token(&env);
        if si + sp > 0 {
            token.transfer(&c.terms.developer, &c.terms.bank, &(si + sp));
        }
        if ji + jp > 0 {
            token.transfer(&c.terms.developer, &c.terms.pool, &(ji + jp));
        }
        Self::save(&env, credit_id, &c);
        Repaid { credit_id, senior_interest: si, senior_principal: sp, junior_interest: ji, junior_principal: jp }
            .publish(&env);
        Ok(total)
    }

    /// The bank closes the credit: undisbursed funds go back to each funder. Debt still
    /// outstanding stays recorded (a loss, absorbed by the junior tranche first because
    /// repayments always went senior first).
    pub fn close(env: Env, credit_id: u32) -> Result<(), Error> {
        let mut c = Self::load(&env, credit_id)?;
        c.terms.bank.require_auth();
        if c.closed {
            return Err(Error::Closed);
        }
        Self::accrue(&env, &mut c);
        let token = Self::token(&env);
        let this = env.current_contract_address();
        let senior_idle = c.senior.funded - c.senior.outstanding - c.senior.repaid_principal;
        let junior_idle = c.junior.funded - c.junior.outstanding - c.junior.repaid_principal;
        if senior_idle > 0 {
            token.transfer(&this, &c.terms.bank, &senior_idle);
        }
        if junior_idle > 0 {
            token.transfer(&this, &c.terms.pool, &junior_idle);
        }
        c.senior.funded -= senior_idle;
        c.junior.funded -= junior_idle;
        c.closed = true;
        Self::save(&env, credit_id, &c);
        Ok(())
    }

    /// Credit state with interest accrued up to now (read-only view).
    pub fn credit(env: Env, credit_id: u32) -> Option<Credit> {
        let mut c: Credit = env.storage().persistent().get(&DataKey::Credit(credit_id))?;
        Self::accrue(&env, &mut c);
        Some(c)
    }

    pub fn disbursements(env: Env, credit_id: u32) -> Vec<Disbursement> {
        env.storage()
            .persistent()
            .get(&DataKey::Disbursements(credit_id))
            .unwrap_or(Vec::new(&env))
    }

    fn accrue(env: &Env, c: &mut Credit) {
        let now = env.ledger().timestamp();
        let dt = now.saturating_sub(c.last_accrual) as u128;
        if dt > 0 {
            let interest = |principal: i128, rate: u32| -> i128 {
                (principal.max(0) as u128 * rate as u128 * dt / (BPS * YEAR_SECONDS)) as i128
            };
            c.senior.interest_due += interest(c.senior.outstanding, c.terms.senior_rate_bps);
            c.junior.interest_due += interest(c.junior.outstanding, c.terms.junior_rate_bps);
            c.last_accrual = now;
        }
    }

    fn token(env: &Env) -> token::Client<'_> {
        let addr: Address = env.storage().instance().get(&DataKey::Token).unwrap();
        token::Client::new(env, &addr)
    }

    fn load(env: &Env, credit_id: u32) -> Result<Credit, Error> {
        env.storage().persistent().get(&DataKey::Credit(credit_id)).ok_or(Error::UnknownCredit)
    }

    fn save(env: &Env, credit_id: u32, c: &Credit) {
        env.storage().persistent().set(&DataKey::Credit(credit_id), c);
    }
}

#[cfg(test)]
mod fixtures;
#[cfg(test)]
mod test;
