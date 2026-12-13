pragma circom 2.1.6;

// Octoul presales covenant
//
// The bank's construction loan keeps disbursing only while presales cover a minimum share of the
// loan. The developer proves that, without revealing what any unit sold for:
//
//   sum(amount[i]) * 10000 >= loanAmount * coverageBps
//
// The trust company (fiducia) holds the presale contracts and registers on chain a single
// commitment to them: presalesRoot = Poseidon(Poseidon(amount[i], salt[i]) for i in 0..N).
// The proof outputs that root, so the contract only accepts it if it equals the registered one.
//
// Public:  presalesRoot (output), loanAmount, coverageBps, creditId
// Private: amount[N], salt[N]   (unused slots: amount = 0, salt = 0)

include "./lib/poseidon.circom";

template RangeCheck(n) {
    signal input in;
    signal bits[n];
    var acc = 0;
    var weight = 1;
    for (var i = 0; i < n; i++) {
        bits[i] <-- (in >> i) & 1;
        bits[i] * (bits[i] - 1) === 0;
        acc += bits[i] * weight;
        weight += weight;
    }
    acc === in;
}

// a <= b, both already range checked below 2^n.
template AtMost(n) {
    signal input a;
    signal input b;
    component diff = RangeCheck(n);
    diff.in <== b - a;
}

template PresalesCovenant(N) {
    signal input loanAmount;
    signal input coverageBps;
    signal input creditId;
    signal input amount[N];
    signal input salt[N];
    signal output presalesRoot;

    component loanRange = RangeCheck(64);
    loanRange.in <== loanAmount;
    component coverageRange = RangeCheck(16);
    coverageRange.in <== coverageBps;

    // Binds the proof to one credit so it cannot be replayed on another.
    signal creditSquare;
    creditSquare <== creditId * creditId;

    component amountRange[N];
    component leaf[N];
    component root = Poseidon(N);
    signal running[N + 1];
    running[0] <== 0;

    for (var i = 0; i < N; i++) {
        amountRange[i] = RangeCheck(64);
        amountRange[i].in <== amount[i];
        leaf[i] = Poseidon(2);
        leaf[i].inputs[0] <== amount[i];
        leaf[i].inputs[1] <== salt[i];
        root.inputs[i] <== leaf[i].out;
        running[i + 1] <== running[i] + amount[i];
    }
    presalesRoot <== root.out;

    // Coverage: loan * coverage <= presales * 10000. Both sides fit in 96 bits.
    signal required;
    required <== loanAmount * coverageBps;
    signal covered;
    covered <== running[N] * 10000;
    component cap = AtMost(96);
    cap.a <== required;
    cap.b <== covered;
}

component main {public [loanAmount, coverageBps, creditId]} = PresalesCovenant(16);
