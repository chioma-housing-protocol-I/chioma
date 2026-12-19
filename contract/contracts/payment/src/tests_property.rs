//! Property-based tests for payment arithmetic invariants.
//!
//! Uses `proptest` to verify that `calculate_payment_split`,
//! `calculate_rent_for_period`, `compute_fee` (late fees), and related
//! math never violate key invariants regardless of input values.
//!
//! Fuzz run size (#2258): the invariant blocks below use the crate-wide
//! `PROPTEST_CASES` env var (set to 10 000 in CI, see
//! `.github/workflows/contract-ci-cd.yml`) when present, falling back to
//! proptest's default of 256 for fast local `cargo test` runs. The
//! dedicated `overflow_fuzz` module always runs its own 10 000-case config
//! regardless of that env var, since it targets exactly the inputs
//! (amounts near `i128::MAX`/`MIN`) that only show up at a high case count.

use proptest::prelude::*;

use crate::late_fee::compute_fee;
use crate::payment_impl::{calculate_payment_split, calculate_rent_for_period};
use crate::types::{EscalationType, LateFeeConfig, RentEscalationConfig};

// ─── calculate_payment_split invariants ──────────────────────────────────────

proptest! {
    /// landlord + agent always equals the original amount.
    #[test]
    fn prop_split_sums_to_amount(
        amount in 0i128..1_000_000_000_000i128,
        commission_bps in 0u32..=10_000u32,
    ) {
        let (landlord, agent) = calculate_payment_split(&amount, &commission_bps);
        prop_assert_eq!(
            landlord + agent,
            amount,
            "landlord={} + agent={} != amount={}",
            landlord,
            agent,
            amount
        );
    }

    /// Landlord and agent shares are both non-negative.
    #[test]
    fn prop_split_shares_non_negative(
        amount in 0i128..1_000_000_000_000i128,
        commission_bps in 0u32..=10_000u32,
    ) {
        let (landlord, agent) = calculate_payment_split(&amount, &commission_bps);
        prop_assert!(landlord >= 0, "landlord={landlord} must be >= 0");
        prop_assert!(agent >= 0, "agent={agent} must be >= 0");
    }

    /// Zero commission: agent gets nothing, landlord gets everything.
    #[test]
    fn prop_split_zero_commission(
        amount in 0i128..1_000_000_000_000i128,
    ) {
        let (landlord, agent) = calculate_payment_split(&amount, &0u32);
        prop_assert_eq!(agent, 0);
        prop_assert_eq!(landlord, amount);
    }

    /// Full commission (10 000 bps = 100%): landlord gets nothing.
    #[test]
    fn prop_split_full_commission(
        amount in 0i128..1_000_000_000_000i128,
    ) {
        let (landlord, _agent) = calculate_payment_split(&amount, &10_000u32);
        prop_assert_eq!(landlord, 0);
    }

    /// Larger commission means a smaller landlord share.
    #[test]
    fn prop_split_larger_commission_smaller_landlord(
        amount in 1i128..1_000_000_000_000i128,
        bps_lo in 0u32..=4_999u32,
        bps_hi in 5_000u32..=10_000u32,
    ) {
        let (landlord_lo, _) = calculate_payment_split(&amount, &bps_lo);
        let (landlord_hi, _) = calculate_payment_split(&amount, &bps_hi);
        prop_assert!(
            landlord_hi <= landlord_lo,
            "landlord_hi={landlord_hi} must be <= landlord_lo={landlord_lo}"
        );
    }
}

// ─── calculate_rent_for_period invariants ────────────────────────────────────

proptest! {
    /// FixedAnnual: escalated rent is always >= base rent.
    #[test]
    fn prop_fixed_annual_rent_gte_base(
        base_rent in 0i128..1_000_000_000i128,
        payment_number in 1u32..=120u32,
        annual_rate_bps in 0u32..=10_000u32,
        payments_per_year in 1u32..=52u32,
    ) {
        let env = soroban_sdk::Env::default();
        let config = RentEscalationConfig {
            agreement_id: soroban_sdk::String::from_str(&env, "AGR-PROP"),
            annual_rate_bps,
            payments_per_year,
            escalation_type: EscalationType::FixedAnnual,
        };
        let rent = calculate_rent_for_period(base_rent, payment_number, &config);
        prop_assert!(
            rent >= base_rent,
            "rent={rent} must be >= base_rent={base_rent}"
        );
    }

    /// None escalation: rent always equals base rent regardless of config values.
    #[test]
    fn prop_none_escalation_constant_rent(
        base_rent in 0i128..1_000_000_000i128,
        payment_number in 1u32..=120u32,
        annual_rate_bps in 0u32..=10_000u32,
        payments_per_year in 1u32..=52u32,
    ) {
        let env = soroban_sdk::Env::default();
        let config = RentEscalationConfig {
            agreement_id: soroban_sdk::String::from_str(&env, "AGR-NONE"),
            annual_rate_bps,
            payments_per_year,
            escalation_type: EscalationType::None,
        };
        let rent = calculate_rent_for_period(base_rent, payment_number, &config);
        prop_assert_eq!(
            rent,
            base_rent,
            "None escalation: rent={} must equal base_rent={}",
            rent,
            base_rent
        );
    }

    /// First payment period always equals base rent.
    #[test]
    fn prop_first_period_equals_base_rent(
        base_rent in 0i128..1_000_000_000i128,
        annual_rate_bps in 0u32..=10_000u32,
        payments_per_year in 1u32..=52u32,
    ) {
        let env = soroban_sdk::Env::default();
        let config = RentEscalationConfig {
            agreement_id: soroban_sdk::String::from_str(&env, "AGR-P1"),
            annual_rate_bps,
            payments_per_year,
            escalation_type: EscalationType::FixedAnnual,
        };
        let rent = calculate_rent_for_period(base_rent, 1, &config);
        prop_assert_eq!(rent, base_rent);
    }

    /// Zero escalation rate keeps rent constant across all periods.
    #[test]
    fn prop_zero_escalation_rate_constant_rent(
        base_rent in 0i128..1_000_000_000i128,
        payment_number in 1u32..=120u32,
        payments_per_year in 1u32..=52u32,
    ) {
        let env = soroban_sdk::Env::default();
        let config = RentEscalationConfig {
            agreement_id: soroban_sdk::String::from_str(&env, "AGR-ZERO"),
            annual_rate_bps: 0,
            payments_per_year,
            escalation_type: EscalationType::FixedAnnual,
        };
        let rent = calculate_rent_for_period(base_rent, payment_number, &config);
        prop_assert_eq!(rent, base_rent);
    }
}

// ─── compute_fee (late fee) invariants ───────────────────────────────────────

proptest! {
    /// Late fee is always non-negative.
    #[test]
    fn prop_late_fee_non_negative(
        base_amount in 0i128..1_000_000_000i128,
        days_late in 0u32..=365u32,
        late_fee_pct in 0u32..=100u32,
        grace_period_days in 0u32..=30u32,
        max_late_fee in 0i128..1_000_000_000i128,
    ) {
        let env = soroban_sdk::Env::default();
        let config = LateFeeConfig {
            agreement_id: soroban_sdk::String::from_str(&env, "AGR-FEE"),
            late_fee_percentage: late_fee_pct,
            grace_period_days,
            max_late_fee,
            compounding: false,
        };
        let fee = compute_fee(&config, base_amount, days_late);
        prop_assert!(fee >= 0, "fee={fee} must be >= 0");
    }

    /// Within the grace period, the late fee is always zero.
    #[test]
    fn prop_within_grace_period_zero_fee(
        base_amount in 0i128..1_000_000_000i128,
        grace_period_days in 1u32..=30u32,
        late_fee_pct in 1u32..=100u32,
    ) {
        let env = soroban_sdk::Env::default();
        let config = LateFeeConfig {
            agreement_id: soroban_sdk::String::from_str(&env, "AGR-GRACE"),
            late_fee_percentage: late_fee_pct,
            grace_period_days,
            max_late_fee: 0,
            compounding: false,
        };
        // days_late == grace_period_days means still within grace (not exceeded)
        let fee = compute_fee(&config, base_amount, grace_period_days);
        prop_assert_eq!(fee, 0, "within grace period fee must be zero");
    }

    /// Late fee never exceeds the configured max_late_fee (when max > 0).
    #[test]
    fn prop_late_fee_capped_at_max(
        base_amount in 1i128..1_000_000_000i128,
        days_late in 30u32..=365u32,
        late_fee_pct in 1u32..=100u32,
        max_late_fee in 1i128..100_000i128,
    ) {
        let env = soroban_sdk::Env::default();
        let config = LateFeeConfig {
            agreement_id: soroban_sdk::String::from_str(&env, "AGR-CAP"),
            late_fee_percentage: late_fee_pct,
            grace_period_days: 0,
            max_late_fee,
            compounding: false,
        };
        let fee = compute_fee(&config, base_amount, days_late);
        prop_assert!(
            fee <= max_late_fee,
            "fee={fee} must be <= max_late_fee={max_late_fee}"
        );
    }

    /// Zero base amount always yields zero fee.
    #[test]
    fn prop_zero_base_amount_zero_fee(
        days_late in 0u32..=365u32,
        late_fee_pct in 0u32..=100u32,
        grace_period_days in 0u32..=30u32,
    ) {
        let env = soroban_sdk::Env::default();
        let config = LateFeeConfig {
            agreement_id: soroban_sdk::String::from_str(&env, "AGR-ZERO"),
            late_fee_percentage: late_fee_pct,
            grace_period_days,
            max_late_fee: 0,
            compounding: false,
        };
        let fee = compute_fee(&config, 0, days_late);
        prop_assert_eq!(fee, 0, "zero base amount must yield zero fee");
    }
}

// ─── Overflow fuzzing (#2258) ────────────────────────────────────────────────
//
// The blocks above use "realistic" ranges (amounts up to ~1e12, the largest
// plausible token amount) so the sum/non-negativity invariants hold exactly.
// This module instead fuzzes the full `i128`/`u32` domain, including values
// right at `i128::MAX`/`i128::MIN`, specifically to catch arithmetic
// overflow panics rather than to check business-level correctness.
//
// Edge case found (documented, fixed in `payment_impl::calculate_payment_split`):
// `amount * commission_rate` could exceed `i128::MAX` for an `amount` near
// `i128::MAX` with any non-zero commission, panicking the contract on
// overflow in a debug/test build. Fixed by switching to
// `saturating_mul`/`saturating_sub`, so the function now clamps instead of
// panicking. At these extreme, unrealistic magnitudes the landlord+agent
// sum invariant is allowed to saturate rather than hold exactly — real
// token amounts never approach `i128::MAX`, so this tradeoff only affects
// values with no real-world meaning.
mod overflow_fuzz {
    use super::*;

    proptest! {
        #![proptest_config(ProptestConfig::with_cases(10_000))]

        /// calculate_payment_split never panics for any amount/commission_rate,
        /// including values at the extremes of their ranges.
        #[test]
        fn prop_split_never_panics(
            amount in any::<i128>(),
            commission_rate in any::<u32>(),
        ) {
            // Reaching this line without panicking is the assertion.
            let (landlord, agent) = calculate_payment_split(&amount, &commission_rate);
            let _ = (landlord, agent);
        }

        /// compute_fee never panics for any config/amount/days_late combination,
        /// including values at the extremes of their ranges. It already used
        /// saturating arithmetic before #2258; this fuzzes that guarantee at
        /// a higher case count than the invariant blocks above.
        #[test]
        fn prop_compute_fee_never_panics(
            base_amount in any::<i128>(),
            days_late in any::<u32>(),
            late_fee_pct in any::<u32>(),
            grace_period_days in any::<u32>(),
            max_late_fee in any::<i128>(),
            compounding in any::<bool>(),
        ) {
            let env = soroban_sdk::Env::default();
            let config = LateFeeConfig {
                agreement_id: soroban_sdk::String::from_str(&env, "AGR-OVERFLOW"),
                late_fee_percentage: late_fee_pct,
                grace_period_days,
                max_late_fee,
                compounding,
            };
            let fee = compute_fee(&config, base_amount, days_late);
            let _ = fee;
        }

        /// calculate_rent_for_period never panics for any input, including a
        /// payment_number/payments_per_year combination that implies an
        /// unrealistically large number of escalation years.
        ///
        /// `payment_number` is capped at 10 000 (rather than `any::<u32>()`)
        /// deliberately: the function compounds with an unbounded `for`
        /// loop over `years_passed`, so a `payment_number` near `u32::MAX`
        /// with `payments_per_year == 1` would make this fuzz test itself
        /// run for an effectively unbounded number of loop iterations
        /// (found while writing this test — a real resource-exhaustion
        /// edge case, distinct from the arithmetic-overflow one this suite
        /// targets, and out of scope for #2258 to fix). 10 000 is still far
        /// beyond any realistic number of rent payments.
        #[test]
        fn prop_rent_for_period_never_panics(
            base_rent in any::<i128>(),
            payment_number in 0u32..=10_000u32,
            annual_rate_bps in any::<u32>(),
            payments_per_year in 0u32..=52u32,
        ) {
            let env = soroban_sdk::Env::default();
            let config = RentEscalationConfig {
                agreement_id: soroban_sdk::String::from_str(&env, "AGR-OVERFLOW"),
                annual_rate_bps,
                payments_per_year,
                escalation_type: EscalationType::FixedAnnual,
            };
            let rent = calculate_rent_for_period(base_rent, payment_number, &config);
            let _ = rent;
        }
    }

    /// Explicit boundary regression for the overflow found by
    /// `prop_split_never_panics`: the largest possible amount with a
    /// non-trivial commission must clamp, not panic.
    #[test]
    fn split_at_i128_max_does_not_panic() {
        let (landlord, agent) = calculate_payment_split(&i128::MAX, &10_000u32);
        assert!(landlord >= 0);
        assert!(agent >= 0);
    }

    #[test]
    fn split_at_i128_min_does_not_panic() {
        let (landlord, agent) = calculate_payment_split(&i128::MIN, &10_000u32);
        // No further claim about sign/magnitude here: a negative `amount` is
        // outside the type's documented domain (payment amounts are always
        // >= 0), so the only real requirement is "does not panic".
        let _ = (landlord, agent);
    }
}
