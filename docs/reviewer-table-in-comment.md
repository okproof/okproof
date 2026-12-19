# Reviewer table in the pull request comment

With the Action's `reviewer-table` input on (the default) and a `results` input, the single okproof
pull request comment ends with a collapsed `Reviewer table` section: each criterion, what the pull
request changed in it, its result and level, and the tests that claim it. The table is cut at a
row boundary at 20,000 characters (the comment limit is far larger, but the table is a convenience)
and then says to see the job summary for the full table. The job summary still has the whole table.
