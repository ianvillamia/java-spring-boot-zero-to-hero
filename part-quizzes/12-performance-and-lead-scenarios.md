# Part 12 · Performance and lead scenarios — Part Quiz

Questions for [learning/12-performance-and-lead-scenarios](../learning/12-performance-and-lead-scenarios). Format: see [README.md](README.md).

## pq12-soak-test

- type: identification
- lesson: 12.1
- clue: The kind of performance test that runs normal traffic, like 50 users, for hours while you watch heap memory. It's the one that catches memory leaks. (two words)
- answer: `soak test`
- aliases: `soak`
- explanation: Each kind asks one question: smoke (does it work at all), load (normal busy traffic), stress and spike (beyond normal), and this one (hours of it).

## pq12-averages-lie

- type: recall
- lesson: 12.1
- question: Why do teams report p95 and p99 rather than the average response time?
- model_answer: An average blends fast and slow requests into one number that may describe nobody. Nine requests at 20 ms and
  one at 2,000 ms average 218 ms. p95 and p99 show what the slowest people really waited, and they're the ones
  who complain.
- key_points:
  - An average hides the slow tail
  - p95 means 1 request in 20 was slower
  - Write the target on a percentile, not the average

## pq12-virtual-user

- type: identification
- lesson: 12.2
- clue: In k6, one simulated person who runs the script's default function again and again until the test ends. (two words)
- answer: `virtual user`
- aliases: `VU`
- explanation: 100 of them, each with sleep(1) as think time, made about 64 requests per second against the notebook page.

## pq12-threshold

- type: identification
- lesson: 12.2
- clue: A pass/fail rule on a k6 metric, such as p(95)<200 on http_req_duration. When it's crossed, k6 marks it ✗ and exits with code 99.
- answer: `threshold`
- aliases: `thresholds`
- explanation: Without one, every k6 run ends with ✓ and exit code 0, however slow the page was.

## pq12-exit-zero

- type: recall
- lesson: 12.2
- question: Why did the first load.js run exit with code 0 even though one request in 20 took a second or more?
- model_answer: k6 only fails a run when a pass/fail rule on a metric is crossed. The script had stages and a check on the
  status, but no rule on http_req_duration, so the run counted as a success. With http_req_duration: ['p(95)<200']
  added, the same kind of run exits with 99.
- key_points:
  - A check only counts; it never fails the run
  - Only a rule on a metric changes the exit code
  - A non-zero exit code is what stops a build

## pq12-pg-stat-statements

- type: identification
- lesson: 12.3
- clue: The PostgreSQL extension that adds up calls, mean time and total time for every query the server runs, so you can sort by total cost and find the costliest one.
- answer: `pg_stat_statements`
- explanation: It loads at startup through shared_preload_libraries, then CREATE EXTENSION turns it on in the database.

## pq12-seq-scan

- type: identification
- lesson: 12.3
- clue: The EXPLAIN plan step where PostgreSQL reads every row of the note table, then throws most of them away with a Filter. A big "Rows Removed by Filter" sits under it. (two words)
- answer: `Seq Scan`
- aliases: `sequential scan`, `Parallel Seq Scan`
- explanation: An index on (notebook_id, created_at DESC) replaced it with an Index Scan: 27 pages read instead of 11,366.

## pq12-jstack

- type: identification
- lesson: 12.3
- clue: The JDK tool that takes a thread dump of a running JVM by its process id. In the Notes lab, its output showed 71 Tomcat threads parked in HikariPool.getConnection.
- answer: `jstack`
- explanation: Take two or three dumps a few seconds apart. A thread stuck in the same place every time is your suspect.

## pq12-bigger-pool

- type: recall
- lesson: 12.3
- question: Why is a bigger connection pool the wrong first fix when hikaricp_connections_pending stays above zero?
- model_answer: Pending only says requests are waiting. A thread dump shows who holds the connections: in the Notes lab, 10
  threads slept inside a @Transactional method. A bigger pool lets 20 threads sleep instead, and the queue comes
  back with more users. Move the slow work out of the transaction.
- key_points:
  - Find who holds the connections first
  - A bigger pool only hides slow work inside a transaction
  - Keep transactions short

## pq12-concurrently

- type: identification
- lesson: 12.4
- clue: The word you add to CREATE INDEX so PostgreSQL builds the index while inserts, updates and deletes on the table keep running. It can't run inside a transaction block.
- answer: `CONCURRENTLY`
- aliases: `CREATE INDEX CONCURRENTLY`
- explanation: The payday index on ledger_entry was built this way while salary credits kept flowing. In a Flyway migration, also set transactional-lock: false.

## pq12-keyset-pagination

- type: identification
- lesson: 12.4
- clue: Paging that asks for "the 20 entries older than the last one I saw", using the (created_at, id) of the previous page's last row, so page 50 costs the same as page 1. (two words)
- answer: `keyset pagination`
- aliases: `cursor pagination`, `keyset`
- explanation: OFFSET 980 walked 1,000 index entries to return 20 (6.43 ms). Continuing from the last row read 21 (0.30 ms).

## pq12-index-first

- type: recall
- lesson: 12.4
- question: In the payday incident, why did the index go out first, before the projection and the paging fix?
- model_answer: It was the safest big win: no deploy and no code change, and built with CONCURRENTLY so writes kept flowing.
  It removed the full scan that made every request read about 193 MB. The two code fixes needed testing, so they
  shipped in the next release.
- key_points:
  - The safest change with the biggest win goes first
  - No deploy needed, and writes keep flowing
  - Code fixes ship tested, in the next release

## pq12-merchant-n-plus-one

- type: recall
- lesson: 12.4
- question: How did the team remove the 16 merchant lookups on every history page?
- model_answer: With a DTO projection: one JPQL select new LedgerEntryResponse(...) with left join e.merchant m, so each page
  is a single query with the merchant's name joined in. A join fetch also works when the code needs the entities
  themselves.
- key_points:
  - The lazy merchant cost one query per entry (N+1)
  - select new builds the DTO in one query
  - join fetch is the choice when you need entities

## pq12-idle-in-transaction

- type: identification
- lesson: 12.5
- clue: The pg_stat_activity state of a session that holds a transaction open, with its row locks, while the app is busy elsewhere, for example in an HTTP call. (three words)
- answer: `idle in transaction`
- explanation: Seven of the ten pooled sessions showed it during the outage: the database sat idle while the app waited on the fraud service.

## pq12-idempotency-key

- type: identification
- lesson: 12.5
- clue: A unique value the mobile app sends with each transfer and repeats on every retry. The server stores it under a UNIQUE constraint, so a retry never moves money twice. (two words)
- answer: `idempotency key`
- aliases: `Idempotency-Key`
- explanation: Migration V44 added a unique index on fund_transfer.idempotency_key, and TransferLedger.move returns the stored transfer for a repeat.

## pq12-balances-fail

- type: recall
- lesson: 12.5
- question: Why did GET /api/balances fail when only transfers were slow?
- model_answer: Every feature shares one connection pool. Transfers held all 10 connections during fraud and SMS calls inside
  @Transactional, so balance requests waited the full 30-second connection-timeout and failed with HikariPool's
  "Connection is not available" error.
- key_points:
  - One pool is shared by every feature
  - Transfers held connections during HTTP calls
  - Everyone else waited the full connection-timeout, then failed

## pq12-lock-order

- type: recall
- lesson: 12.5
- question: How does SELECT * FROM account WHERE id IN (:id1, :id2) ORDER BY id FOR UPDATE prevent deadlocks between A -> B and B -> A transfers?
- model_answer: Both transfers lock the smaller id first, so the second one waits for the first instead of holding the other
  row. No circle of waits can form. The primary key index returns rows in id order, and LockRows locks each one as
  it arrives.
- key_points:
  - Every transaction locks in the same order
  - The second one waits its turn, so no circle forms
  - The replay went from 62 deadlocks to 0

## pq12-http-outside-transaction

- type: recall
- lesson: 12.5
- question: Why must the fraud check run outside the @Transactional method?
- model_answer: A transaction holds a pooled connection, and its row locks, until it commits. A 1.2 s fraud call inside it keeps
  both busy for the whole call, so ten connections served about five transfers a second. Outside, a connection is
  held for milliseconds. Put the transactional part in a separate bean, so the proxy applies.
- key_points:
  - The connection and locks are held for the whole HTTP call
  - Call partners before or after the short transaction
  - Use a separate bean, so the transaction proxy applies
