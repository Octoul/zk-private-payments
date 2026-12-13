# Vendored circomlib

`poseidon.circom` and `poseidon_constants.circom` copied unchanged from circomlib 2.0.5 (iden3, GPL-3.0).
Vendored because Caatinga circuits cannot include files from `node_modules` (FRICTION_LOG F-015, F-024).

The constants were generated for the BN254 scalar field. This project compiles on BLS12-381, where they
are still valid field elements, but the parameters were not generated or analysed for that field. Fine
for a testnet demo; a production version needs Poseidon parameters generated for BLS12-381.
