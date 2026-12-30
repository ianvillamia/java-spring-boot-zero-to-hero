# Part 12 · Performance and lead scenarios

Identification items for [learning/12-performance-and-lead-scenarios](../learning/12-performance-and-lead-scenarios). Format: see [README.md](README.md).

## p95

- lesson: 12.1
- answer: `p95`
- aliases: `95th percentile`
- v1: The response time that 95% of requests beat. One request in 20 was slower, so it shows the slow tail an average hides.
- v2: You time 200 requests to GET /notebooks/7/notes and sort them fastest first. The 190th one says 0.336 s. Which number is that? (three characters)
- explanation: Averages lie: the same run averaged 0.219 s. Write targets on a percentile, like "under 200 ms, with fewer than 1% errors".

## k6-threshold

- lesson: 12.2
- answer: `threshold`
- aliases: `thresholds`
- v1: A pass/fail rule on a k6 metric. When the rule is crossed, k6 marks it with ✗ and exits with code 99, which fails a build.
- v2: Your load.js shows p(95)=1s for the Notes app, yet k6 exits with code 0. Which k6 option, set to http_req_duration: ['p(95)<200'], makes that run fail?
- explanation: Without one, every run ends with ✓. The average (180 ms) would have passed; the p95 rule failed at 353.57 ms.

## pg-stat-statements

- lesson: 12.3
- answer: `pg_stat_statements`
- v1: A PostgreSQL extension that adds up calls, mean time and total time for every query the server runs.
- v2: The k6 load test on the Notes app fails, and you want the one query that uses the most database time in total. Which extension do you load with shared_preload_libraries, then query ordered by total_exec_time?
- explanation: It named the query behind NoteRepository's findTop20ByNotebookIdOrderByCreatedAtDesc: 6,842 calls at 110.8 ms each.

## keyset-pagination

- lesson: 12.4
- answer: `keyset pagination`
- aliases: `cursor pagination`, `keyset`
- v1: Paging that continues from the last row the client saw, using its sort values, instead of skipping rows with OFFSET. Every page costs about the same. (two words)
- v2: Page 50 of an account's history walks 1,000 index entries to return 20. The fix sends the last entry's created_at and id back, and asks only for older rows. Which paging style is that? (two words)
- explanation: With an index on (account_id, created_at DESC), page 50 dropped from 6.43 ms to 0.30 ms, and its cost no longer grows with depth.

## idle-in-transaction

- lesson: 12.5
- answer: `idle in transaction`
- v1: The pg_stat_activity state of a session that has an open transaction but is waiting for its client to send the next command. (three words)
- v2: During the transfer outage, seven of ten pooled sessions show this state with wait_event ClientRead, while the app waits on fraud and SMS calls. Which state is it? (three words)
- explanation: The database was idle; the app held connections and row locks during HTTP calls. Move outside calls out of @Transactional.
