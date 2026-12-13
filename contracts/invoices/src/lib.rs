#![no_std]
//! Octoul sealed approvals.
//!
//! Every approval or transition of a construction document is signed by a project party
//! (client, supervisor or contractor) and stored with its ledger and timestamp, so any
//! third party can check who approved what and when.
//!
//! Lifecycle stages: offer (pre-contract), progress billing, change orders and closeout.
//! Progress billing has its own flow with escrow and a FairPrice proof:
//!
//! 1. `create_milestone`: the client publishes reference prices, budgeted quantities,
//!    markup and a fixed exchange rate, and deposits the USDC ceiling into escrow.
//! 2. `certify`: the supervisor fixes the executed quantities (each <= budgeted).
//! 3. `submit_invoice`: the contractor bills a COP total with a Groth16 proof that some
//!    private (quantity, unit price) breakdown respects the certified quantities and the
//!    price caps. The contract rebuilds the public signals from its own storage.
//! 4. `approve` pays total / rate in USDC to the contractor and refunds the rest to the
//!    client; `reject` sends the invoice back so the contractor can resubmit.

use soroban_sdk::{
    contract, contractclient, contracterror, contractevent, contractimpl, contracttype,
    crypto::bls12_381::{
        Bls12381Fr as Fr, Bls12381G1Affine as G1Affine, Bls12381G2Affine as G2Affine,
    },
    symbol_short, token, Address, BytesN, Env, Symbol, Vec, U256,
};

/// Number of item slots in the circuit (`FairInvoice(4)`).
pub const ITEMS: u32 = 4;
/// USDC uses 7 decimals.
const USDC_UNIT: u128 = 10_000_000;
/// Exchange rates are stored in COP cents per USD (4.100,00 COP = 410_000).
const RATE_SCALE: u128 = 100;
const BPS: u128 = 10_000;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    UnknownMilestone = 1,
    AlreadyInvoiced = 2,
    InvalidProof = 3,
    WrongItemCount = 4,
    MarkupTooHigh = 5,
    MilestoneExists = 6,
    NotCertified = 7,
    OverBudget = 8,
    WrongStatus = 9,
    NotAParty = 10,
    PartiesNotSet = 11,
    InvalidRate = 12,
    WrongStage = 13,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[contracttype]
pub enum Stage {
    Offer = 0,
    Progress = 1,
    ChangeOrder = 2,
    Closeout = 3,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[contracttype]
pub enum Status {
    /// Funded, waiting for the supervisor's certification.
    Open = 0,
    /// Quantities certified, the contractor can bill.
    Certified = 1,
    /// Invoice submitted with a valid proof, waiting for the supervisor.
    InReview = 2,
    /// Sent back by the supervisor; the contractor can resubmit.
    Rejected = 3,
    /// Approved and paid out of escrow.
    Paid = 4,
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
pub struct Parties {
    pub client: Address,
    pub supervisor: Address,
    pub contractor: Address,
}

#[derive(Clone, Debug, Eq, PartialEq)]
#[contracttype]
pub struct Milestone {
    pub markup_bps: u32,
    /// COP cents per USD.
    pub rate: u64,
    pub ref_price: Vec<u64>,
    pub budget_qty: Vec<u32>,
    /// Empty until the supervisor certifies.
    pub cert_qty: Vec<u32>,
    /// USDC (7 decimals) held in escrow for this milestone.
    pub escrow: i128,
    pub status: Status,
    /// Hash of the milestone's terms document (acta de inicio, price list).
    pub terms_hash: BytesN<32>,
}

#[derive(Clone, Debug, Eq, PartialEq)]
#[contracttype]
pub struct Invoice {
    /// COP.
    pub total: u128,
    /// USDC paid, 0 until approved.
    pub paid: i128,
    pub ledger: u32,
}

/// One signed step of a document's approval history.
#[derive(Clone, Debug, Eq, PartialEq)]
#[contracttype]
pub struct Seal {
    pub action: Symbol,
    pub signer: Address,
    pub role: Symbol,
    pub doc_hash: BytesN<32>,
    pub ledger: u32,
    pub timestamp: u64,
}

#[derive(Clone)]
#[contracttype]
enum DataKey {
    Admin,
    Verifier,
    Token,
    Parties,
    Milestone(u32),
    Invoice(u32),
    Seals(Stage, u32),
}

#[contractevent]
pub struct Sealed {
    #[topic]
    pub stage: Stage,
    #[topic]
    pub doc_id: u32,
    pub action: Symbol,
    pub signer: Address,
    pub role: Symbol,
    pub doc_hash: BytesN<32>,
}

#[contractevent]
pub struct InvoicePaid {
    #[topic]
    pub milestone_id: u32,
    pub contractor: Address,
    pub total: u128,
    pub paid: i128,
    pub refunded: i128,
}

/// Interface of the Caatinga Groth16 verifier this contract calls.
#[contractclient(name = "VerifierClient")]
pub trait VerifierInterface {
    fn verify_proof_embedded(env: Env, proof: Proof, pub_signals: Vec<Fr>) -> bool;
}

fn fr(env: &Env, value: u128) -> Fr {
    Fr::from_u256(U256::from_u128(env, value))
}

/// USDC owed for a COP amount at `rate` COP cents per USD, rounded down.
pub fn cop_to_usdc(total_cop: u128, rate: u64) -> i128 {
    (total_cop * USDC_UNIT * RATE_SCALE / rate as u128) as i128
}

/// Highest COP total the proof can accept: sum of ref * budget * (1 + markup), in USDC,
/// rounded up so the payment can never exceed the escrow.
pub fn ceiling_usdc(ref_price: &Vec<u64>, budget_qty: &Vec<u32>, markup_bps: u32, rate: u64) -> i128 {
    let mut sum: u128 = 0;
    for i in 0..ref_price.len() {
        sum += ref_price.get(i).unwrap() as u128 * budget_qty.get(i).unwrap() as u128;
    }
    let num = sum * (BPS + markup_bps as u128) * USDC_UNIT * RATE_SCALE;
    let den = BPS * rate as u128;
    ((num + den - 1) / den) as i128
}

#[contract]
pub struct Invoices;

#[contractimpl]
impl Invoices {
    pub fn __constructor(env: Env, admin: Address, verifier: Address, token: Address) {
        env.storage().instance().set(&DataKey::Admin, &admin);
        env.storage().instance().set(&DataKey::Verifier, &verifier);
        env.storage().instance().set(&DataKey::Token, &token);
    }

    pub fn admin(env: Env) -> Address {
        env.storage().instance().get(&DataKey::Admin).unwrap()
    }

    pub fn verifier(env: Env) -> Address {
        env.storage().instance().get(&DataKey::Verifier).unwrap()
    }

    pub fn token(env: Env) -> Address {
        env.storage().instance().get(&DataKey::Token).unwrap()
    }

    pub fn upgrade(env: Env, new_wasm_hash: BytesN<32>) {
        Self::admin(env.clone()).require_auth();
        env.deployer().update_current_contract_wasm(new_wasm_hash);
    }

    /// Registers the project's client, supervisor (interventoría) and contractor.
    pub fn set_parties(env: Env, client: Address, supervisor: Address, contractor: Address) {
        Self::admin(env.clone()).require_auth();
        env.storage()
            .instance()
            .set(&DataKey::Parties, &Parties { client, supervisor, contractor });
    }

    pub fn parties(env: Env) -> Option<Parties> {
        env.storage().instance().get(&DataKey::Parties)
    }

    /// Seals a step of an offer, change order or closeout document. The signer's role is
    /// derived from the registered parties. Progress billing uses its own flow below.
    pub fn seal(
        env: Env,
        signer: Address,
        stage: Stage,
        doc_id: u32,
        action: Symbol,
        doc_hash: BytesN<32>,
    ) -> Result<(), Error> {
        if stage == Stage::Progress {
            return Err(Error::WrongStage);
        }
        signer.require_auth();
        let role = Self::role_of(&env, &signer)?;
        Self::record(&env, stage, doc_id, action, signer, role, doc_hash);
        Ok(())
    }

    pub fn seals(env: Env, stage: Stage, doc_id: u32) -> Vec<Seal> {
        env.storage()
            .persistent()
            .get(&DataKey::Seals(stage, doc_id))
            .unwrap_or(Vec::new(&env))
    }

    /// Client publishes the milestone terms and deposits the USDC ceiling into escrow.
    pub fn create_milestone(
        env: Env,
        milestone_id: u32,
        markup_bps: u32,
        rate: u64,
        ref_price: Vec<u64>,
        budget_qty: Vec<u32>,
        terms_hash: BytesN<32>,
    ) -> Result<i128, Error> {
        let parties = Self::require_parties(&env)?;
        parties.client.require_auth();
        if ref_price.len() != ITEMS || budget_qty.len() != ITEMS {
            return Err(Error::WrongItemCount);
        }
        if markup_bps > 10_000 {
            return Err(Error::MarkupTooHigh);
        }
        if rate == 0 {
            return Err(Error::InvalidRate);
        }
        if env.storage().persistent().has(&DataKey::Milestone(milestone_id)) {
            return Err(Error::MilestoneExists);
        }
        let escrow = ceiling_usdc(&ref_price, &budget_qty, markup_bps, rate);
        token::Client::new(&env, &Self::token(env.clone())).transfer(
            &parties.client,
            &env.current_contract_address(),
            &escrow,
        );
        let milestone = Milestone {
            markup_bps,
            rate,
            ref_price,
            budget_qty,
            cert_qty: Vec::new(&env),
            escrow,
            status: Status::Open,
            terms_hash: terms_hash.clone(),
        };
        env.storage().persistent().set(&DataKey::Milestone(milestone_id), &milestone);
        Self::record(
            &env,
            Stage::Progress,
            milestone_id,
            symbol_short!("created"),
            parties.client,
            symbol_short!("client"),
            terms_hash,
        );
        Ok(escrow)
    }

    /// Supervisor certifies executed quantities, each at most the budgeted quantity.
    pub fn certify(
        env: Env,
        milestone_id: u32,
        cert_qty: Vec<u32>,
        doc_hash: BytesN<32>,
    ) -> Result<(), Error> {
        let parties = Self::require_parties(&env)?;
        parties.supervisor.require_auth();
        let mut m = Self::load(&env, milestone_id)?;
        if m.status != Status::Open && m.status != Status::Certified {
            return Err(Error::WrongStatus);
        }
        if cert_qty.len() != ITEMS {
            return Err(Error::WrongItemCount);
        }
        for i in 0..ITEMS {
            if cert_qty.get(i).unwrap() > m.budget_qty.get(i).unwrap() {
                return Err(Error::OverBudget);
            }
        }
        m.cert_qty = cert_qty;
        m.status = Status::Certified;
        env.storage().persistent().set(&DataKey::Milestone(milestone_id), &m);
        Self::record(
            &env,
            Stage::Progress,
            milestone_id,
            symbol_short!("certified"),
            parties.supervisor,
            symbol_short!("supervisr"),
            doc_hash,
        );
        Ok(())
    }

    /// Contractor bills the milestone. An invalid proof fails with `InvalidProof`.
    pub fn submit_invoice(
        env: Env,
        milestone_id: u32,
        total: u128,
        proof: Proof,
        doc_hash: BytesN<32>,
    ) -> Result<(), Error> {
        let parties = Self::require_parties(&env)?;
        parties.contractor.require_auth();
        let mut m = Self::load(&env, milestone_id)?;
        match m.status {
            Status::Certified | Status::Rejected => {}
            Status::Open => return Err(Error::NotCertified),
            _ => return Err(Error::AlreadyInvoiced),
        }

        let signals = Self::public_signals(&env, milestone_id, total, &m);
        let verifier = VerifierClient::new(&env, &Self::verifier(env.clone()));
        if !verifier.verify_proof_embedded(&proof, &signals) {
            return Err(Error::InvalidProof);
        }

        m.status = Status::InReview;
        env.storage().persistent().set(&DataKey::Milestone(milestone_id), &m);
        let invoice = Invoice { total, paid: 0, ledger: env.ledger().sequence() };
        env.storage().persistent().set(&DataKey::Invoice(milestone_id), &invoice);
        Self::record(
            &env,
            Stage::Progress,
            milestone_id,
            symbol_short!("submitted"),
            parties.contractor,
            symbol_short!("contractr"),
            doc_hash,
        );
        Ok(())
    }

    /// Supervisor approves: pays total / rate to the contractor, refunds the rest.
    pub fn approve(env: Env, milestone_id: u32, doc_hash: BytesN<32>) -> Result<i128, Error> {
        let parties = Self::require_parties(&env)?;
        parties.supervisor.require_auth();
        let mut m = Self::load(&env, milestone_id)?;
        if m.status != Status::InReview {
            return Err(Error::WrongStatus);
        }
        let mut invoice: Invoice = env
            .storage()
            .persistent()
            .get(&DataKey::Invoice(milestone_id))
            .ok_or(Error::UnknownMilestone)?;
        let paid = cop_to_usdc(invoice.total, m.rate);
        let refunded = m.escrow - paid;
        let token = token::Client::new(&env, &Self::token(env.clone()));
        let this = env.current_contract_address();
        token.transfer(&this, &parties.contractor, &paid);
        if refunded > 0 {
            token.transfer(&this, &parties.client, &refunded);
        }
        m.status = Status::Paid;
        m.escrow = 0;
        invoice.paid = paid;
        env.storage().persistent().set(&DataKey::Milestone(milestone_id), &m);
        env.storage().persistent().set(&DataKey::Invoice(milestone_id), &invoice);
        Self::record(
            &env,
            Stage::Progress,
            milestone_id,
            symbol_short!("approved"),
            parties.supervisor,
            symbol_short!("supervisr"),
            doc_hash,
        );
        InvoicePaid {
            milestone_id,
            contractor: parties.contractor,
            total: invoice.total,
            paid,
            refunded,
        }
        .publish(&env);
        Ok(paid)
    }

    /// Supervisor sends the invoice back. `doc_hash` points to the written reasons.
    pub fn reject(env: Env, milestone_id: u32, doc_hash: BytesN<32>) -> Result<(), Error> {
        let parties = Self::require_parties(&env)?;
        parties.supervisor.require_auth();
        let mut m = Self::load(&env, milestone_id)?;
        if m.status != Status::InReview {
            return Err(Error::WrongStatus);
        }
        m.status = Status::Rejected;
        env.storage().persistent().set(&DataKey::Milestone(milestone_id), &m);
        Self::record(
            &env,
            Stage::Progress,
            milestone_id,
            symbol_short!("rejected"),
            parties.supervisor,
            symbol_short!("supervisr"),
            doc_hash,
        );
        Ok(())
    }

    pub fn milestone(env: Env, milestone_id: u32) -> Option<Milestone> {
        env.storage().persistent().get(&DataKey::Milestone(milestone_id))
    }

    pub fn invoice(env: Env, milestone_id: u32) -> Option<Invoice> {
        env.storage().persistent().get(&DataKey::Invoice(milestone_id))
    }

    fn require_parties(env: &Env) -> Result<Parties, Error> {
        env.storage().instance().get(&DataKey::Parties).ok_or(Error::PartiesNotSet)
    }

    fn role_of(env: &Env, who: &Address) -> Result<Symbol, Error> {
        let p = Self::require_parties(env)?;
        if *who == p.client {
            Ok(symbol_short!("client"))
        } else if *who == p.supervisor {
            Ok(symbol_short!("supervisr"))
        } else if *who == p.contractor {
            Ok(symbol_short!("contractr"))
        } else {
            Err(Error::NotAParty)
        }
    }

    fn load(env: &Env, milestone_id: u32) -> Result<Milestone, Error> {
        env.storage()
            .persistent()
            .get(&DataKey::Milestone(milestone_id))
            .ok_or(Error::UnknownMilestone)
    }

    fn record(
        env: &Env,
        stage: Stage,
        doc_id: u32,
        action: Symbol,
        signer: Address,
        role: Symbol,
        doc_hash: BytesN<32>,
    ) {
        let key = DataKey::Seals(stage, doc_id);
        let mut seals: Vec<Seal> = env.storage().persistent().get(&key).unwrap_or(Vec::new(env));
        seals.push_back(Seal {
            action: action.clone(),
            signer: signer.clone(),
            role: role.clone(),
            doc_hash: doc_hash.clone(),
            ledger: env.ledger().sequence(),
            timestamp: env.ledger().timestamp(),
        });
        env.storage().persistent().set(&key, &seals);
        Sealed { stage, doc_id, action, signer, role, doc_hash }.publish(env);
    }

    /// Same order as the circuit: total, markupBps, milestoneId, refPrice[4], certQty[4].
    fn public_signals(env: &Env, milestone_id: u32, total: u128, m: &Milestone) -> Vec<Fr> {
        let mut signals = Vec::new(env);
        signals.push_back(fr(env, total));
        signals.push_back(fr(env, m.markup_bps as u128));
        signals.push_back(fr(env, milestone_id as u128));
        for p in m.ref_price.iter() {
            signals.push_back(fr(env, p as u128));
        }
        for q in m.cert_qty.iter() {
            signals.push_back(fr(env, q as u128));
        }
        signals
    }
}

#[cfg(test)]
mod fixtures;
#[cfg(test)]
mod test;
