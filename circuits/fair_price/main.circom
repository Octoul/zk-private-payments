pragma circom 2.1.6;

// Octoul FairPrice
//
// A contractor bills a construction milestone. The proof shows that the invoice is fair
// without revealing the contractor's unit prices (their cost analysis, a trade secret):
//
//   1. every billed quantity is at most the quantity the supervisor certified,
//   2. every unit price is at most the reference price plus the allowed markup,
//   3. the invoice total equals the sum of quantity x unit price over all items.
//
// Public:  total, markupBps, milestoneId, refPrice[N], certQty[N]
// Private: qty[N], price[N]
//
// Unused item slots are billed with qty = 0.

// Constrains `in` to the range [0, 2^n).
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

// Constrains a <= b, assuming both are already range checked below 2^n.
// If a > b the difference wraps around the field and cannot fit in n bits.
template AtMost(n) {
    signal input a;
    signal input b;
    component diff = RangeCheck(n);
    diff.in <== b - a;
}

template FairInvoice(N) {
    signal input total;
    signal input markupBps;
    signal input milestoneId;
    signal input refPrice[N];
    signal input certQty[N];

    signal input qty[N];
    signal input price[N];

    component markupRange = RangeCheck(16);
    markupRange.in <== markupBps;

    component totalRange = RangeCheck(128);
    totalRange.in <== total;

    // Binds the proof to one milestone so it cannot be replayed on another.
    signal milestoneSquare;
    milestoneSquare <== milestoneId * milestoneId;

    component qtyRange[N];
    component certRange[N];
    component priceRange[N];
    component refRange[N];
    component qtyCap[N];
    component priceCap[N];

    signal scaledPrice[N];
    signal priceCeiling[N];
    signal line[N];
    signal running[N + 1];
    running[0] <== 0;

    for (var i = 0; i < N; i++) {
        qtyRange[i] = RangeCheck(32);
        qtyRange[i].in <== qty[i];
        certRange[i] = RangeCheck(32);
        certRange[i].in <== certQty[i];
        priceRange[i] = RangeCheck(64);
        priceRange[i].in <== price[i];
        refRange[i] = RangeCheck(64);
        refRange[i].in <== refPrice[i];

        // 1. qty <= certified qty
        qtyCap[i] = AtMost(32);
        qtyCap[i].a <== qty[i];
        qtyCap[i].b <== certQty[i];

        // 2. price * 10000 <= refPrice * (10000 + markupBps)
        scaledPrice[i] <== price[i] * 10000;
        priceCeiling[i] <== refPrice[i] * (10000 + markupBps);
        priceCap[i] = AtMost(96);
        priceCap[i].a <== scaledPrice[i];
        priceCap[i].b <== priceCeiling[i];

        // 3. running sum of qty * price
        line[i] <== qty[i] * price[i];
        running[i + 1] <== running[i] + line[i];
    }

    total === running[N];
}

component main {public [total, markupBps, milestoneId, refPrice, certQty]} = FairInvoice(4);
