extern crate std;

use soroban_sdk::{
    contract, contractimpl,
    crypto::bls12_381::{Bls12381G1Affine as G1Affine, Bls12381G2Affine as G2Affine},
    testutils::{Address as _, Ledger as _},
    token::{StellarAssetClient, TokenClient},
    Address, BytesN, Env, U256, Vec,
};

use crate::{
    fixtures, invoices, loan_usdc, CreditContract, CreditContractClient, Error, Proof, Terms,
};

const CREDIT: u32 = 1;
const MILESTONE: u32 = 3;
/// Paid for Acta 3 in `invoices`: 40.106,0975609 USDC.
const ACTA_PAID: i128 = 401_060_975_609;
const YEAR: u64 = 31_536_000;

/// Stand-in for the `invoices` contract: same read interface, settable state.
#[contract]
pub struct MockInvoices;

#[contractimpl]
impl MockInvoices {
    pub fn set(env: Env, id: u32, status: invoices::Status, paid: i128) {
        env.storage().instance().set(&id, &(status, paid));
    }

    pub fn milestone(env: Env, id: u32) -> Option<invoices::Milestone> {
        let (status, _): (invoices::Status, i128) = env.storage().instance().get(&id)?;
        Some(invoices::Milestone {
            markup_bps: 500,
            rate: 410_000,
            ref_price: Vec::new(&env),
            budget_qty: Vec::new(&env),
            cert_qty: Vec::new(&env),
            escrow: 0,
            status,
            terms_hash: BytesN::from_array(&env, &[0; 32]),
        })
    }

    pub fn invoice(env: Env, id: u32) -> Option<invoices::Invoice> {
        let (_, paid): (invoices::Status, i128) = env.storage().instance().get(&id)?;
        Some(invoices::Invoice { total: 164_435_000, paid, ledger: 1 })
    }
}

struct Setup<'a> {
    env: Env,
    credit: CreditContractClient<'a>,
    inv: MockInvoicesClient<'a>,
    usdc: TokenClient<'a>,
    terms: Terms,
}

fn proof(env: &Env) -> Proof {
    Proof {
        a: G1Affine::from_array(env, &fixtures::PROOF_A),
        b: G2Affine::from_array(env, &fixtures::PROOF_B),
        c: G1Affine::from_array(env, &fixtures::PROOF_C),
    }
}

fn root(env: &Env) -> U256 {
    U256::from_be_bytes(
        env,
        &soroban_sdk::Bytes::from_array(env, &dec_to_be32(fixtures::PUBLIC_SIGNALS[0])),
    )
}

fn dec_to_be32(s: &str) -> [u8; 32] {
    // Decimal string to 32 big-endian bytes (schoolbook, enough for test fixtures).
    let mut out = [0u8; 32];
    for ch in s.bytes() {
        let mut carry = (ch - b'0') as u32;
        for byte in out.iter_mut().rev() {
            let v = *byte as u32 * 10 + carry;
            *byte = (v & 0xff) as u8;
            carry = v >> 8;
        }
    }
    out
}

fn setup<'a>() -> Setup<'a> {
    let env = Env::default();
    env.mock_all_auths();
    env.cost_estimate().budget().reset_unlimited();
    let admin = Address::generate(&env);
    let sac = env.register_stellar_asset_contract_v2(Address::generate(&env));
    let minter = StellarAssetClient::new(&env, &sac.address());

    let terms = Terms {
        developer: Address::generate(&env),
        bank: Address::generate(&env),
        pool: Address::generate(&env),
        fiduciary: Address::generate(&env),
        loan_cop: 48_000_000_000,
        rate: 410_000,
        senior_bps: 7_000,
        senior_rate_bps: 1_200,
        junior_rate_bps: 1_800,
        coverage_bps: 6_000,
        scale_div: 1_000,
    };
    minter.mint(&terms.bank, &1_000_000_0000000);
    minter.mint(&terms.pool, &1_000_000_0000000);
    minter.mint(&terms.developer, &1_000_000_0000000);

    let verifier = env.register(covenant_verifier::Groth16Verifier {}, (admin.clone(),));
    let inv_id = env.register(MockInvoices {}, ());
    let id = env.register(CreditContract {}, (admin, inv_id.clone(), verifier, sac.address()));
    Setup {
        credit: CreditContractClient::new(&env, &id),
        inv: MockInvoicesClient::new(&env, &inv_id),
        usdc: TokenClient::new(&env, &sac.address()),
        env,
        terms,
    }
}

/// Credit created and fully funded, presales registered and covenant proven.
fn ready<'a>() -> Setup<'a> {
    let s = setup();
    let total = s.credit.create_credit(&CREDIT, &s.terms);
    let c = s.credit.credit(&CREDIT).unwrap();
    assert_eq!(c.senior.commitment + c.junior.commitment, total);
    s.credit.fund(&CREDIT, &s.terms.bank, &c.senior.commitment);
    s.credit.fund(&CREDIT, &s.terms.pool, &c.junior.commitment);
    s.credit.set_presales_root(&CREDIT, &root(&s.env));
    s.credit.prove_covenant(&CREDIT, &proof(&s.env));
    s
}

#[test]
fn fixtures_match_the_demo_credit() {
    assert_eq!(fixtures::PUBLIC_SIGNALS[1], "48000000000");
    assert_eq!(fixtures::PUBLIC_SIGNALS[2], "6000");
    assert_eq!(fixtures::PUBLIC_SIGNALS[3], "1");
}

#[test]
fn loan_is_split_senior_junior_at_testnet_scale() {
    let s = setup();
    // 48.000 M COP / 4.100 / 1.000 = 11.707,3170731 USDC.
    assert_eq!(loan_usdc(&s.terms), 117_073_170_731);
    s.credit.create_credit(&CREDIT, &s.terms);
    let c = s.credit.credit(&CREDIT).unwrap();
    assert_eq!(c.senior.commitment, 81_951_219_511);
    assert_eq!(c.junior.commitment, 35_121_951_220);
}

#[test]
fn funding_is_capped_and_limited_to_funders() {
    let s = setup();
    s.credit.create_credit(&CREDIT, &s.terms);
    let c = s.credit.credit(&CREDIT).unwrap();
    assert_eq!(
        s.credit.try_fund(&CREDIT, &s.terms.bank, &(c.senior.commitment + 1)),
        Err(Ok(Error::OverCommitment))
    );
    let stranger = Address::generate(&s.env);
    assert_eq!(s.credit.try_fund(&CREDIT, &stranger, &1), Err(Ok(Error::NotAFunder)));
}

#[test]
fn approved_acta_with_covenant_disburses_70_30() {
    let s = ready();
    s.inv.set(&MILESTONE, &invoices::Status::Paid, &ACTA_PAID);
    let before = s.usdc.balance(&s.terms.developer);
    let amount = s.credit.disburse(&CREDIT, &MILESTONE);
    assert_eq!(amount, ACTA_PAID / 1_000);
    assert_eq!(s.usdc.balance(&s.terms.developer), before + amount);
    let d = s.credit.disbursements(&CREDIT).get(0).unwrap();
    assert_eq!(d.senior, amount * 7 / 10);
    assert_eq!(d.senior + d.junior, amount);
    assert_eq!(s.credit.credit(&CREDIT).unwrap().disbursed, amount);
}

#[test]
fn acta_not_paid_does_not_disburse() {
    let s = ready();
    s.inv.set(&MILESTONE, &invoices::Status::InReview, &0);
    assert_eq!(s.credit.try_disburse(&CREDIT, &MILESTONE), Err(Ok(Error::ActaNotApproved)));
    assert_eq!(s.credit.try_disburse(&CREDIT, &99), Err(Ok(Error::ActaNotApproved)));
}

#[test]
fn acta_disburses_only_once() {
    let s = ready();
    s.inv.set(&MILESTONE, &invoices::Status::Paid, &ACTA_PAID);
    s.credit.disburse(&CREDIT, &MILESTONE);
    assert_eq!(s.credit.try_disburse(&CREDIT, &MILESTONE), Err(Ok(Error::AlreadyDisbursed)));
}

#[test]
fn no_covenant_no_disbursement() {
    let s = setup();
    s.credit.create_credit(&CREDIT, &s.terms);
    let c = s.credit.credit(&CREDIT).unwrap();
    s.credit.fund(&CREDIT, &s.terms.bank, &c.senior.commitment);
    s.credit.fund(&CREDIT, &s.terms.pool, &c.junior.commitment);
    s.inv.set(&MILESTONE, &invoices::Status::Paid, &ACTA_PAID);
    assert_eq!(s.credit.try_disburse(&CREDIT, &MILESTONE), Err(Ok(Error::CovenantNotMet)));
    assert_eq!(s.credit.try_prove_covenant(&CREDIT, &proof(&s.env)), Err(Ok(Error::NoPresalesRoot)));
}

#[test]
fn new_presales_root_suspends_the_covenant() {
    let s = ready();
    s.credit.set_presales_root(&CREDIT, &U256::from_u32(&s.env, 7));
    s.inv.set(&MILESTONE, &invoices::Status::Paid, &ACTA_PAID);
    assert_eq!(s.credit.try_disburse(&CREDIT, &MILESTONE), Err(Ok(Error::CovenantNotMet)));
    // The old proof does not match the new commitment.
    assert_eq!(
        s.credit.try_prove_covenant(&CREDIT, &proof(&s.env)),
        Err(Ok(Error::InvalidCovenantProof))
    );
}

#[test]
fn covenant_proof_is_bound_to_loan_terms() {
    let s = setup();
    let mut terms = s.terms.clone();
    terms.coverage_bps = 7_000;
    s.credit.create_credit(&CREDIT, &terms);
    s.credit.set_presales_root(&CREDIT, &root(&s.env));
    assert_eq!(
        s.credit.try_prove_covenant(&CREDIT, &proof(&s.env)),
        Err(Ok(Error::InvalidCovenantProof))
    );
}

#[test]
fn tampered_covenant_proof_is_rejected() {
    let s = setup();
    s.credit.create_credit(&CREDIT, &s.terms);
    s.credit.set_presales_root(&CREDIT, &root(&s.env));
    let mut bad = proof(&s.env);
    bad.a = bad.c.clone();
    assert_eq!(s.credit.try_prove_covenant(&CREDIT, &bad), Err(Ok(Error::InvalidCovenantProof)));
}

#[test]
fn interest_accrues_and_repayment_goes_senior_first() {
    let s = ready();
    s.inv.set(&MILESTONE, &invoices::Status::Paid, &ACTA_PAID);
    let amount = s.credit.disburse(&CREDIT, &MILESTONE);
    s.env.ledger().with_mut(|l| l.timestamp += YEAR);
    let c = s.credit.credit(&CREDIT).unwrap();
    // One year of simple interest: 12 % senior, 18 % junior.
    let d = s.credit.disbursements(&CREDIT).get(0).unwrap();
    assert_eq!(c.senior.interest_due, d.senior * 12 / 100);
    assert_eq!(c.junior.interest_due, d.junior * 18 / 100);

    let bank_before = s.usdc.balance(&s.terms.bank);
    let pool_before = s.usdc.balance(&s.terms.pool);
    // Enough for senior interest and principal, and a part of the junior interest.
    let partial = c.senior.interest_due + c.senior.outstanding + 1_000;
    s.credit.repay(&CREDIT, &partial);
    let c2 = s.credit.credit(&CREDIT).unwrap();
    assert_eq!(c2.senior.outstanding, 0);
    assert_eq!(c2.senior.interest_due, 0);
    assert_eq!(c2.junior.outstanding, d.junior);
    assert_eq!(s.usdc.balance(&s.terms.bank), bank_before + c.senior.interest_due + d.senior);
    assert_eq!(s.usdc.balance(&s.terms.pool), pool_before + 1_000);

    // Overpaying only takes what is owed.
    let owed = c2.junior.interest_due + c2.junior.outstanding;
    assert_eq!(s.credit.repay(&CREDIT, &(owed + 999_999)), owed);
    assert_eq!(s.credit.try_repay(&CREDIT, &1), Err(Ok(Error::NothingOwed)));
    let _ = amount;
}

#[test]
fn close_returns_idle_funds_and_keeps_the_loss_on_record() {
    let s = ready();
    s.inv.set(&MILESTONE, &invoices::Status::Paid, &ACTA_PAID);
    let amount = s.credit.disburse(&CREDIT, &MILESTONE);
    let c = s.credit.credit(&CREDIT).unwrap();
    let bank_before = s.usdc.balance(&s.terms.bank);
    s.credit.close(&CREDIT);
    let d = s.credit.disbursements(&CREDIT).get(0).unwrap();
    assert_eq!(s.usdc.balance(&s.terms.bank), bank_before + c.senior.funded - d.senior);
    let closed = s.credit.credit(&CREDIT).unwrap();
    assert!(closed.closed);
    assert_eq!(closed.senior.outstanding + closed.junior.outstanding, amount);
    assert_eq!(s.credit.try_disburse(&CREDIT, &4), Err(Ok(Error::Closed)));
}
