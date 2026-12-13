extern crate std;

use soroban_sdk::{
    crypto::bls12_381::{Bls12381G1Affine as G1Affine, Bls12381G2Affine as G2Affine},
    symbol_short,
    testutils::{Address as _, Events as _},
    token::{StellarAssetClient, TokenClient},
    vec, Address, BytesN, Env, Vec,
};

use crate::{
    ceiling_usdc, cop_to_usdc, fixtures, Error, Invoices, InvoicesClient, Proof, Stage, Status,
};

// Milestone 3 (foundations) of Altavista 93: concrete m3, rebar kg, excavation m3,
// formwork m2. Values match circuits/fair_price/input.json.
const MILESTONE: u32 = 3;
const TOTAL: u128 = 164_435_000;
const MARKUP_BPS: u32 = 500;
/// 4.100,00 COP per USD.
const RATE: u64 = 410_000;
/// 168.100.000 COP budget * 1,05 / 4.100 = 43.050 USDC.
const ESCROW: i128 = 430_500_000_000;
/// 164.435.000 / 4.100 = 40.106,0975609 USDC (rounded down to 7 decimals).
const PAID: i128 = 401_060_975_609;

struct Setup<'a> {
    env: Env,
    client: InvoicesClient<'a>,
    usdc: TokenClient<'a>,
    owner: Address,
    supervisor: Address,
    contractor: Address,
}

fn hash(env: &Env, b: u8) -> BytesN<32> {
    BytesN::from_array(env, &[b; 32])
}

fn refs(env: &Env) -> Vec<u64> {
    vec![env, 680_000u64, 5_200, 38_000, 42_000]
}

fn budget(env: &Env) -> Vec<u32> {
    vec![env, 125u32, 10_000, 310, 460]
}

fn certified(env: &Env) -> Vec<u32> {
    vec![env, 120u32, 9_800, 300, 450]
}

/// Contracts deployed, parties set, client funded. No milestone yet.
fn bare<'a>() -> Setup<'a> {
    let env = Env::default();
    env.mock_all_auths();
    env.cost_estimate().budget().reset_unlimited();
    let admin = Address::generate(&env);
    let owner = Address::generate(&env);
    let supervisor = Address::generate(&env);
    let contractor = Address::generate(&env);

    let issuer = Address::generate(&env);
    let sac = env.register_stellar_asset_contract_v2(issuer);
    StellarAssetClient::new(&env, &sac.address()).mint(&owner, &1_000_000_0000000);

    let verifier_id = env.register(verifier::Groth16Verifier {}, (admin.clone(),));
    let invoices_id = env.register(Invoices {}, (admin, verifier_id, sac.address()));
    let client = InvoicesClient::new(&env, &invoices_id);
    client.set_parties(&owner, &supervisor, &contractor);
    let usdc = TokenClient::new(&env, &sac.address());
    Setup { env, client, usdc, owner, supervisor, contractor }
}

/// Milestone 3 created and funded.
fn setup<'a>() -> Setup<'a> {
    let s = bare();
    s.client.create_milestone(&MILESTONE, &MARKUP_BPS, &RATE, &refs(&s.env), &budget(&s.env), &hash(&s.env, 1));
    s
}

/// Milestone 3 created, funded and certified.
fn certified_setup<'a>() -> Setup<'a> {
    let s = setup();
    s.client.certify(&MILESTONE, &certified(&s.env), &hash(&s.env, 2));
    s
}

fn proof(env: &Env) -> Proof {
    Proof {
        a: G1Affine::from_array(env, &fixtures::PROOF_A),
        b: G2Affine::from_array(env, &fixtures::PROOF_B),
        c: G1Affine::from_array(env, &fixtures::PROOF_C),
    }
}

#[test]
fn fixtures_match_the_demo_milestone() {
    assert_eq!(fixtures::PUBLIC_SIGNALS[0], "164435000");
    assert_eq!(fixtures::PUBLIC_SIGNALS[2], "3");
}

#[test]
fn rounding_helpers() {
    let env = Env::default();
    assert_eq!(ceiling_usdc(&refs(&env), &budget(&env), MARKUP_BPS, RATE), ESCROW);
    assert_eq!(cop_to_usdc(TOTAL, RATE), PAID);
    // A ceiling that does not divide evenly rounds up, a payment rounds down.
    assert_eq!(ceiling_usdc(&vec![&env, 1u64, 0, 0, 0], &vec![&env, 1u32, 0, 0, 0], 0, 300), 3_333_334);
    assert_eq!(cop_to_usdc(1, 300), 3_333_333);
}

#[test]
fn create_milestone_moves_the_ceiling_into_escrow() {
    let s = setup();
    assert_eq!(s.usdc.balance(&s.client.address), ESCROW);
    let m = s.client.milestone(&MILESTONE).unwrap();
    assert_eq!(m.escrow, ESCROW);
    assert_eq!(m.status, Status::Open);
}

#[test]
fn full_flow_pays_contractor_and_refunds_client() {
    let s = certified_setup();
    let before = s.usdc.balance(&s.owner);
    s.client.submit_invoice(&MILESTONE, &TOTAL, &proof(&s.env), &hash(&s.env, 3));
    assert_eq!(s.client.milestone(&MILESTONE).unwrap().status, Status::InReview);
    assert_eq!(s.usdc.balance(&s.contractor), 0);

    let paid = s.client.approve(&MILESTONE, &hash(&s.env, 4));
    assert_eq!(paid, PAID);
    assert_eq!(s.usdc.balance(&s.contractor), PAID);
    assert_eq!(s.usdc.balance(&s.owner), before + ESCROW - PAID);
    assert_eq!(s.usdc.balance(&s.client.address), 0);
    assert_eq!(s.client.milestone(&MILESTONE).unwrap().status, Status::Paid);
    assert_eq!(s.client.invoice(&MILESTONE).unwrap().paid, PAID);
}

#[test]
fn every_step_is_sealed_with_role_and_hash() {
    let s = certified_setup();
    s.client.submit_invoice(&MILESTONE, &TOTAL, &proof(&s.env), &hash(&s.env, 3));
    s.client.approve(&MILESTONE, &hash(&s.env, 4));
    // approve emits Sealed and InvoicePaid
    assert_eq!(s.env.events().all().events().len(), 2 + 2);
    let seals = s.client.seals(&Stage::Progress, &MILESTONE);
    let actions: std::vec::Vec<_> = seals.iter().map(|x| x.action).collect();
    assert_eq!(
        actions,
        [symbol_short!("created"), symbol_short!("certified"), symbol_short!("submitted"), symbol_short!("approved")]
    );
    let approved = seals.get(3).unwrap();
    assert_eq!(approved.signer, s.supervisor);
    assert_eq!(approved.role, symbol_short!("supervisr"));
    assert_eq!(approved.doc_hash, hash(&s.env, 4));
}

#[test]
fn invoice_requires_certification() {
    let s = setup();
    let r = s.client.try_submit_invoice(&MILESTONE, &TOTAL, &proof(&s.env), &hash(&s.env, 3));
    assert_eq!(r, Err(Ok(Error::NotCertified)));
}

#[test]
fn certification_cannot_exceed_budget() {
    let s = setup();
    let r = s.client.try_certify(&MILESTONE, &vec![&s.env, 126u32, 9_800, 300, 450], &hash(&s.env, 2));
    assert_eq!(r, Err(Ok(Error::OverBudget)));
}

#[test]
fn inflated_total_is_rejected() {
    let s = certified_setup();
    let r = s.client.try_submit_invoice(&MILESTONE, &200_000_000, &proof(&s.env), &hash(&s.env, 3));
    assert_eq!(r, Err(Ok(Error::InvalidProof)));
    assert!(s.client.invoice(&MILESTONE).is_none());
}

#[test]
fn tampered_proof_is_rejected() {
    let s = certified_setup();
    let mut bad = proof(&s.env);
    bad.a = bad.c.clone();
    let r = s.client.try_submit_invoice(&MILESTONE, &TOTAL, &bad, &hash(&s.env, 3));
    assert_eq!(r, Err(Ok(Error::InvalidProof)));
}

#[test]
fn proof_fails_if_certified_quantities_differ() {
    let s = setup();
    s.client.certify(&MILESTONE, &vec![&s.env, 119u32, 9_800, 300, 450], &hash(&s.env, 2));
    let r = s.client.try_submit_invoice(&MILESTONE, &TOTAL, &proof(&s.env), &hash(&s.env, 3));
    assert_eq!(r, Err(Ok(Error::InvalidProof)));
}

#[test]
fn proof_does_not_transfer_to_another_milestone() {
    let s = certified_setup();
    s.client.create_milestone(&4, &MARKUP_BPS, &RATE, &refs(&s.env), &budget(&s.env), &hash(&s.env, 1));
    s.client.certify(&4, &certified(&s.env), &hash(&s.env, 2));
    let r = s.client.try_submit_invoice(&4, &TOTAL, &proof(&s.env), &hash(&s.env, 3));
    assert_eq!(r, Err(Ok(Error::InvalidProof)));
}

#[test]
fn rejected_invoice_can_be_resubmitted() {
    let s = certified_setup();
    s.client.submit_invoice(&MILESTONE, &TOTAL, &proof(&s.env), &hash(&s.env, 3));
    s.client.reject(&MILESTONE, &hash(&s.env, 9));
    assert_eq!(s.client.milestone(&MILESTONE).unwrap().status, Status::Rejected);
    assert_eq!(s.usdc.balance(&s.client.address), ESCROW);
    s.client.submit_invoice(&MILESTONE, &TOTAL, &proof(&s.env), &hash(&s.env, 5));
    assert_eq!(s.client.approve(&MILESTONE, &hash(&s.env, 6)), PAID);
}

#[test]
fn replay_after_payment_is_rejected() {
    let s = certified_setup();
    s.client.submit_invoice(&MILESTONE, &TOTAL, &proof(&s.env), &hash(&s.env, 3));
    s.client.approve(&MILESTONE, &hash(&s.env, 4));
    let r = s.client.try_submit_invoice(&MILESTONE, &TOTAL, &proof(&s.env), &hash(&s.env, 3));
    assert_eq!(r, Err(Ok(Error::AlreadyInvoiced)));
    assert_eq!(s.client.try_approve(&MILESTONE, &hash(&s.env, 4)), Err(Ok(Error::WrongStatus)));
}

#[test]
fn milestone_cannot_be_recreated() {
    let s = setup();
    let r = s.client.try_create_milestone(&MILESTONE, &MARKUP_BPS, &RATE, &refs(&s.env), &budget(&s.env), &hash(&s.env, 1));
    assert_eq!(r, Err(Ok(Error::MilestoneExists)));
}

#[test]
fn invalid_terms_are_rejected() {
    let s = bare();
    let h = hash(&s.env, 1);
    let three = vec![&s.env, 1u64, 2, 3];
    assert_eq!(
        s.client.try_create_milestone(&5, &MARKUP_BPS, &RATE, &three, &budget(&s.env), &h),
        Err(Ok(Error::WrongItemCount))
    );
    assert_eq!(
        s.client.try_create_milestone(&5, &10_001, &RATE, &refs(&s.env), &budget(&s.env), &h),
        Err(Ok(Error::MarkupTooHigh))
    );
    assert_eq!(
        s.client.try_create_milestone(&5, &MARKUP_BPS, &0, &refs(&s.env), &budget(&s.env), &h),
        Err(Ok(Error::InvalidRate))
    );
}

#[test]
fn unknown_milestone_is_rejected() {
    let s = setup();
    let r = s.client.try_certify(&99, &certified(&s.env), &hash(&s.env, 2));
    assert_eq!(r, Err(Ok(Error::UnknownMilestone)));
}

#[test]
fn other_stages_are_sealed_by_parties_only() {
    let s = bare();
    s.client.seal(&s.contractor, &Stage::Offer, &1, &symbol_short!("submitted"), &hash(&s.env, 7));
    s.client.seal(&s.owner, &Stage::Offer, &1, &symbol_short!("approved"), &hash(&s.env, 7));
    s.client.seal(&s.supervisor, &Stage::ChangeOrder, &2, &symbol_short!("approved"), &hash(&s.env, 8));
    let offer = s.client.seals(&Stage::Offer, &1);
    assert_eq!(offer.len(), 2);
    assert_eq!(offer.get(1).unwrap().role, symbol_short!("client"));
    assert_eq!(s.client.seals(&Stage::ChangeOrder, &2).get(0).unwrap().role, symbol_short!("supervisr"));

    let stranger = Address::generate(&s.env);
    let r = s.client.try_seal(&stranger, &Stage::Closeout, &1, &symbol_short!("approved"), &hash(&s.env, 8));
    assert_eq!(r, Err(Ok(Error::NotAParty)));
    let r = s.client.try_seal(&s.owner, &Stage::Progress, &3, &symbol_short!("approved"), &hash(&s.env, 8));
    assert_eq!(r, Err(Ok(Error::WrongStage)));
}

#[test]
fn milestone_needs_parties() {
    let env = Env::default();
    env.mock_all_auths();
    let admin = Address::generate(&env);
    let sac = env.register_stellar_asset_contract_v2(Address::generate(&env));
    let verifier_id = env.register(verifier::Groth16Verifier {}, (admin.clone(),));
    let id = env.register(Invoices {}, (admin, verifier_id, sac.address()));
    let client = InvoicesClient::new(&env, &id);
    let r = client.try_create_milestone(&3, &MARKUP_BPS, &RATE, &refs(&env), &budget(&env), &hash(&env, 1));
    assert_eq!(r, Err(Ok(Error::PartiesNotSet)));
}
