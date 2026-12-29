# Office company submissions

Apply the three SQL migrations in filename order to the One World BD database.
Deploy `office-workflow.mjs` as part of the complete existing `owbd-api`
source bundle, preserving all other modules, assets and JWT configuration.
The production function is managed through the Supabase deployment workflow.

A submission owns its applicant cases, one simulated order and one receipt.
Individual processing, documents and access handoffs remain case-specific.
Legacy cases without a submission remain separate. The hosted acceptance
journey exercises two synthetic applicants, partial-submission rejection,
order replay, settlement, shared receipt and the second applicant's handoff.
