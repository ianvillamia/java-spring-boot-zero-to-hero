# 12.4 Lead incident #1: the payday 5:00 PM transaction history slowdown

> Builds on: [12.3 Finding the bottleneck: observability, EXPLAIN ANALYZE and thread dumps](03-finding-the-bottleneck.md) for every tool in this lesson, and [12.2 Hands-on load testing Spring Boot with k6](02-load-testing-spring-boot-with-k6.md) for the replay. It also reuses indexes from [5.1 Day-to-day Spring Boot SQL crash course](../05-data/01-sql-crash-course.md), N+1 from [5.4 The N+1 problem, lazy vs eager loading](../05-data/04-n-plus-one-lazy-eager.md) and [5.5 Database migrations with Flyway](../05-data/05-flyway-migrations.md).

### The setting: a fictional Philippine retail bank

Lessons 12.4 and 12.5 leave the Notes app for a **fictional Philippine retail bank**: a made-up bank with a mobile app, a Spring Boot backend and PostgreSQL. The bank, its people and its production numbers are invented. Every query plan, SQL statement and k6 result below comes from a lab copy you can build yourself.

You play the **tech lead**: the engineer who runs the incident, decides what to try, and proves the fix. An **incident** is any problem hurting customers right now. The job is to stop the pain safely, find the real cause, and make sure it doesn't come back.

### Prerequisite check: the incident lab

Start a second PostgreSQL 18 container next to `notes-db`, on port 5433. `-c` passes a setting when PostgreSQL starts, here the same `pg_stat_statements` switch that 12.3 set with `ALTER SYSTEM`:

```bash
docker run --name bank-db -d -p 5433:5432 \
  -e POSTGRES_DB=bank -e POSTGRES_USER=bank -e POSTGRES_PASSWORD=bank \
  postgres:18 -c shared_preload_libraries=pg_stat_statements
docker exec bank-db pg_isready -U bank
```

```
/var/run/postgresql:5432 - accepting connections
```

The bank's tables, as they were on payday. Save this as `bank-schema.sql`:

```sql
CREATE TABLE merchant (id bigint PRIMARY KEY, name text NOT NULL);
CREATE TABLE account (id bigint PRIMARY KEY, account_no text NOT NULL UNIQUE,
                      balance numeric(19,2) NOT NULL, version bigint NOT NULL DEFAULT 0);
CREATE TABLE ledger_entry (
  id          bigserial PRIMARY KEY,
  account_id  bigint NOT NULL REFERENCES account (id),   -- a foreign key, and no index
  merchant_id bigint REFERENCES merchant (id),
  amount      numeric(19,2) NOT NULL,
  description text NOT NULL,
  created_at  timestamptz NOT NULL
);
CREATE EXTENSION pg_stat_statements;
```

`ledger_entry` is the bank's **ledger**: one row for every peso that moves in or out of an account. Then a year of history, saved as `bank-seed.sql`:

```sql
INSERT INTO merchant SELECT n, 'Merchant ' || n FROM generate_series(1, 3000) AS n;
INSERT INTO account SELECT n, 'ACC-' || n, 50000 FROM generate_series(1, 150000) AS n;
INSERT INTO ledger_entry (account_id, merchant_id, amount, description, created_at)
SELECT CASE WHEN n % 1200 = 0 THEN 4521 ELSE 1 + (n::bigint * 7919) % 150000 END,
       1 + floor(random() * 3000)::int, round((random() * 2000)::numeric, 2), 'Purchase ' || n,
       timestamptz '2026-12-30 17:00+08' - (2400000 - n) * interval '13 seconds'
FROM generate_series(1, 2400000) AS n;
VACUUM ANALYZE;
```

- **`CASE WHEN ... THEN ... ELSE ... END`** picks a value by condition. Every 1,200th entry goes to account 4521, a busy account with 2,016 entries. The rest spread over all 150,000 accounts.
- **`random()`** returns a number from 0 to 1, so each entry gets a random merchant and amount. `floor` rounds down.
- **`timestamptz '2026-12-30 17:00+08'`** is 5:00 PM on payday, Philippine time. Each entry is 13 seconds older than the next, so 2.4 million of them span a year.
- `::bigint` makes the multiplication fit; `VACUUM ANALYZE` refreshes the planner's statistics.

```bash
docker exec -i bank-db psql -U bank -d bank < bank-schema.sql
docker exec -i bank-db psql -U bank -d bank < bank-seed.sql
```

```
CREATE TABLE
CREATE TABLE
CREATE TABLE
CREATE EXTENSION
INSERT 0 3000
INSERT 0 150000
INSERT 0 2400000
VACUUM
```

The big insert takes about 25 seconds: 2.4 million ledger entries, about 250 MB.

## 1. What it is

The 30th of the month is payday. Salaries land at 4:30 PM, and at 5:00 PM the app sends a push notification: "Your salary has arrived". Everyone opens their transaction history at once. Five minutes later, this lands in the team's channel:

```text
[FIRING:1] Transaction history p95 above 300 ms
Value: A=12.04
```

`GET /api/accounts/{id}/transactions` normally answers with a p95 of 80 ms. Right now it's 12 s. This lesson walks the whole incident the way a tech lead runs it: **Alert, Diagnose, Fix, Verify**. Every step uses a tool from 12.2 or 12.3, and nothing else.

## 2. Why it matters

A slow history screen at a bank isn't just slow. Customers who can't see their salary assume it's missing. They retry, call the hotline, and post screenshots. Each retry adds load to a system that's already drowning.

A lead's first hour decides how bad it gets:

- **Guessing** ("restart it", "add servers", "make the pool bigger") burns time, and some guesses add load to the database.
- **Evidence** (alert, trace, top query, plan) points at one cause you can fix safely.
- **Proof** (the same plan and the same k6 test, before and after) tells everyone it's really over.

## 3. How it works

### 3.1 Alert: p95 jumps from 80 ms to 12 s at 5:00 PM

The alert is 12.3's Grafana rule on the history endpoint: p95 above `0.3` for a 5-minute pending period. The dashboard tells the rest:

```text
 Panel                                              16:55     17:10
 p95 GET /api/accounts/{id}/transactions            0.08 s    12.04 s
 requests per second, history                       45        380
 hikaricp_connections_active                        2         10
 hikaricp_connections_pending                       0         188
 tomcat_threads_busy_threads                        11        200
```

Traffic went up about eight times, and everything else broke: the pool is full, 188 requests wait for a connection, and all 200 Tomcat threads are busy. A full pool looks like the problem. A lead treats it as a **symptom** until the trace says what the connections are doing.

The first five minutes, before any fix:

1. **Say you've got it.** Post "I'm leading this" in the channel, so two people don't change production at once.
2. **Ask what changed.** No deploy today. Ten days ago, history moved to the new `ledger_entry` table, with a year of entries copied in. This is the first payday since.
3. **Tell support.** Customers' money is safe; only the history screen is slow. Support can say that on the hotline.

### 3.2 Diagnose: replay payday on the lab with k6

Reproduce it before you change anything, so every later fix has a number to beat. The lab app is a copy of the bank's history code (the snippets in 3.4), pointed at `bank-db` on port 5433. Save this as `perf/payday-history.js`:

```javascript
import http from 'k6/http';
import { check, sleep } from 'k6';
export const options = {
  stages: [{ duration: '20s', target: 300 }, { duration: '40s', target: 300 }, { duration: '10s', target: 0 }],
  thresholds: { http_req_duration: ['p(95)<300'], http_req_failed: ['rate<0.01'] },
};

export default function () {
  const account = Math.ceil(Math.random() * 150000);        // any of the 150,000 accounts
  const res = http.get(`http://localhost:8080/api/accounts/${account}/transactions`);
  check(res, { 'status is 200': (r) => r.status === 200 });
  sleep(1);
}
```

Clear the database's counters first with `SELECT pg_stat_statements_reset();`, so step 3.4 counts only this run. Then:

```bash
k6 run payday-history.js
```

```
    http_req_duration
    ✗ 'p(95)<300' p(95)=8.59s

    http_req_duration..............: avg=6.32s min=41.96ms med=7.66s max=13.89s p(90)=8.49s p(95)=8.59s
    http_req_failed................: 0.00%  0 out of 2411
    http_reqs......................: 2411   32.585608/s
```

A laptop with 300 virtual users gets p95 8.59 s and a worst case of 13.89 s. Same shape as production. Now there's a test that fails, and the fix is done when it passes.

### 3.3 Diagnose: follow one slow request

In Grafana, **Explore**, **Tempo**, search for traces of `/api/accounts/{id}/transactions` above 10 seconds, and open one. Its waterfall (12.3):

```text
 trace 4bf92f3577b34da6a3ce929d0e0e4736              0 s                                   12.31 s
 http get /api/accounts/{id}/transactions            ├────────────────────────────────────┤  12.31 s
   connection          (acquired at +8.92 s)                                ├────────────┤  3.39 s
     query             select from ledger_entry                             ├─────────┤     2.71 s
     query             select from merchant                                           ┤     0.4 ms
     query             select from merchant                                           ┤     0.3 ms
     (14 more "select from merchant" spans, each under 1 ms)
```

- **`acquired at +8.92 s`:** the request waited almost 9 seconds for a connection. That's the pool panel's 188 pending.
- **`select from ledger_entry` takes 2.71 s** of the 3.39 s the connection was held. Slow queries keep connections busy, so everyone else queues.
- **16 merchant queries** for one page: one per entry. That pattern has a name from lesson 5.4: **N+1**.

The trace id finds the request's log line (12.3):

```bash
grep 4bf92f3577b34da6a3ce929d0e0e4736 bank-api.log
```

```
{"@timestamp":"2026-12-30T09:05:12.418Z","log":{"level":"INFO","logger":"com.example.bank.ledger.LedgerService"},"process":{"pid":1,"thread":{"name":"http-nio-8080-exec-187"}},"service":{"name":"bank-api","node":{}},"message":"Listed transaction history","traceId":"4bf92f3577b34da6a3ce929d0e0e4736","spanId":"00f067aa0ba902b7","accountId":4521,"page":3,"ecs":{"version":"8.11"}}
```

The `"traceId"` field matches the waterfall. `"page":3` is a clue for later: customers scroll back to compare this salary with last month's.

### 3.4 Diagnose: which query? `pg_stat_statements`

The trace blames the ledger query. `pg_stat_statements` (12.3) says whether that's true across all requests, not just one. Run 12.3's `top.sql` against `bank-db` after the replay, with the query cut to 60 characters to fit:

```
 calls | mean_ms | total_ms |                            query
-------+---------+----------+--------------------------------------------------------------
  2411 |   264.3 |   637297 | select le1_0.id,le1_0.account_id,le1_0.amount,le1_0.created_
 38497 |     0.0 |      962 | select m1_0.id,m1_0.name from merchant m1_0 where m1_0.id=$1
  2411 |     0.0 |       35 | BEGIN READ ONLY
(3 rows)
```

- **The ledger query:** 264.3 ms per call, and almost all of the database's time.
- **The merchant query:** 38,497 calls for 2,411 requests, about 16 per request. Each one is fast; together they're the N+1.

The full ledger statement:

```sql
select le1_0.id,le1_0.account_id,le1_0.amount,le1_0.created_at,le1_0.description,le1_0.merchant_id from ledger_entry le1_0
where le1_0.account_id=$1 order by le1_0.created_at desc offset $2 rows fetch first $3 rows only
```

`offset $2 rows` is **OFFSET pagination**: to show page 3, the database finds the newest entries, skips the first 60, and returns the next 20. Here's the code that sends it:

```java
package com.example.bank.ledger;

public interface LedgerEntryRepository extends JpaRepository<LedgerEntry, Long> {
    List<LedgerEntry> findByAccountIdOrderByCreatedAtDesc(Long accountId, Pageable pageable);
}
```

```java
// LedgerService
@Transactional(readOnly = true)
public List<LedgerEntryResponse> history(Long accountId, int page) {
    return ledgerEntryRepository.findByAccountIdOrderByCreatedAtDesc(accountId, PageRequest.of(page, 20)).stream()
            .map(entry -> new LedgerEntryResponse(entry.getId(), entry.getAmount(), entry.getDescription(),
                    entry.getCreatedAt(), entry.getMerchant().getName()))   // a lazy merchant: one query each
            .toList();
}
```

- **`Pageable`** is Spring Data's "which page, how big" parameter. `PageRequest.of(page, 20)` asks for page `page` of 20 rows, which becomes `offset page × 20`.
- **`entry.getMerchant().getName()`:** `merchant` is a lazy `@ManyToOne` (lesson 5.4), so each touch loads one merchant. `LedgerEntryResponse` is a record with the five values the screen shows.

### 3.5 Diagnose: why is it slow? `EXPLAIN (ANALYZE, BUFFERS)`

Run the ledger query for account 4521's first page, with real values in place of `$1`, `$2` and `$3`. Save this as `explain-history.sql`:

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, account_id, merchant_id, amount, description, created_at
FROM ledger_entry
WHERE account_id = 4521
ORDER BY created_at DESC
OFFSET 0 ROWS FETCH FIRST 20 ROWS ONLY;
```

```bash
docker exec -i bank-db psql -U bank -d bank < explain-history.sql
```

The plan, trimmed to the lines that matter:

```
 Limit  (cost=38475.96..38476.01 rows=20 width=54) (actual time=34.086..35.153 rows=20.00 loops=1)
   Buffers: shared hit=3 read=24743
   ->  Sort  (cost=38475.96..38480.56 rows=1840 width=54) (actual time=34.085..35.150 rows=20.00 loops=1)
         Sort Key: created_at DESC
         Sort Method: top-N heapsort  Memory: 30kB
         ->  Gather  (cost=1000.00..38427.00 rows=1840 width=54) (actual time=0.671..34.764 rows=2016.00 loops=1)
               Workers Planned: 2
               Workers Launched: 2
               ->  Parallel Seq Scan on ledger_entry  (cost=0.00..37243.00 rows=767 width=54) (actual time=0.433..31.585 rows=672.00 loops=3)
                     Filter: (account_id = 4521)
                     Rows Removed by Filter: 799328
                     Buffers: shared read=24743
 Execution Time: 35.201 ms
```

- **`Parallel Seq Scan on ledger_entry`:** every one of the 2.4 million rows is read. Three processes each throw away 799,328 rows to find 2,016.
- **`Buffers: shared read=24743`:** about 193 MB, fetched from outside PostgreSQL's memory cache. The table is bigger than the cache, so the next request reads it all again.
- **35 ms alone.** With 300 requests doing it at once, they fight over CPU and disk: 264 ms on average, 12 s at p95.

Why a full scan? Ask psql to describe the table. `\d` is psql's describe command:

```bash
docker exec bank-db psql -U bank -d bank -c "\d ledger_entry"
```

```
Indexes:
    "ledger_entry_pkey" PRIMARY KEY, btree (id)
Foreign-key constraints:
    "ledger_entry_account_id_fkey" FOREIGN KEY (account_id) REFERENCES account(id)
    "ledger_entry_merchant_id_fkey" FOREIGN KEY (merchant_id) REFERENCES merchant(id)
```

There's a foreign key on `account_id`, but no index. Lesson 5.1 warned about this: H2 indexes foreign keys for you, PostgreSQL doesn't. The migration ten days ago never added one.

### 3.6 Diagnose: write the causes down before fixing anything

A lead writes the evidence in the incident channel, one line per cause, before anyone changes production:

| Cause | Evidence | Fix |
|---|---|---|
| No index on `ledger_entry.account_id` | `Parallel Seq Scan on ledger_entry`, 24,743 pages read per request | An index on `(account_id, created_at DESC)` |
| N+1 merchant lookups | 16 `select from merchant` spans per trace; 38,497 calls in `pg_stat_statements` | One query that joins the merchant |
| OFFSET pagination | `offset $2 rows`; `"page":3` in the log line | A cursor instead of a page number |

Order them by **safety and size of the win**. The index needs no deploy and can't break the app, so it goes first, tonight. The two code changes ship in the next release, each tested.

### 3.7 Fix 1: build the index without blocking payday writes

A plain `CREATE INDEX` blocks every `INSERT`, `UPDATE` and `DELETE` on the table until it finishes. On payday, that means salary credits and transfers wait. Add **`CONCURRENTLY`**, and PostgreSQL builds the index while writes keep flowing. It takes longer, and that's fine.

During an incident, the lead runs it by hand, with a second engineer watching and every command pasted in the channel:

```bash
docker exec bank-db psql -U bank -d bank \
  -c "CREATE INDEX CONCURRENTLY idx_ledger_account_created ON ledger_entry (account_id, created_at DESC);"
```

```
CREATE INDEX
```

About a second on the lab's 2.4 million rows; minutes on a real ledger. The column order matters: `account_id` first, to jump to one account, then `created_at DESC`, so its entries come out newest first, already sorted.

Two traps to know:

- **`CONCURRENTLY` can't run inside a transaction.** Wrapped in `BEGIN;`, PostgreSQL refuses: `ERROR:  CREATE INDEX CONCURRENTLY cannot run inside a transaction block`.
- **If it's cancelled halfway, it leaves an index marked `INVALID`** in `\d ledger_entry`. Drop it with `DROP INDEX CONCURRENTLY` and run the create again.

The same plan, now:

```
 Limit  (cost=0.43..78.30 rows=20 width=54) (actual time=0.120..0.529 rows=20.00 loops=1)
   Buffers: shared hit=3 read=23
   ->  Index Scan using idx_ledger_account_created on ledger_entry  (cost=0.43..7164.48 rows=1840 width=54) (actual time=0.119..0.526 rows=20.00 loops=1)
         Index Cond: (account_id = 4521)
         Index Searches: 1
         Buffers: shared hit=3 read=23
 Execution Time: 0.577 ms
```

`Index Scan using idx_ledger_account_created`: straight to account 4521, newest first, stop after 20. 26 pages instead of 24,743. Within minutes, the production p95 drops under the alert line.

### 3.8 Fix 1, part two: make every environment match

A hand-made change that isn't in a migration comes back to bite: the next fresh database won't have it. The next morning, add a Flyway migration (lesson 5.5) with the same index, alone in its file:

```sql
-- src/main/resources/db/migration/V42__index_ledger_by_account.sql
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_ledger_account_created ON ledger_entry (account_id, created_at DESC);
```

`IF NOT EXISTS` makes it do nothing in production, where the index already exists. Flyway notices `CONCURRENTLY` and runs the file outside a transaction on its own. It logs `Migrating schema "public" to version "42 - index ledger by account" [non-transactional]`.

One more setting, or the migration hangs forever. Flyway keeps a lock in an open transaction while it migrates, and `CONCURRENTLY` waits for every open transaction to finish. In the lab, `pg_stat_activity` (12.3) shows the standoff:

```
 pid |        state        | wait_event_type | wait_event |                     query
-----+---------------------+-----------------+------------+-----------------------------------------------
 121 | idle in transaction | Client          | ClientRead | SELECT COUNT(*) FROM pg_namespace WHERE nspna
 122 | active              | Lock            | virtualxid | CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_l
(2 rows)
```

Session 121 is Flyway's own lock, `idle in transaction`. Session 122 waits on its `virtualxid`, the id of that open transaction, and neither ever moves. Tell Flyway to lock without a transaction:

```yaml
spring:
  flyway:
    postgresql:
      transactional-lock: false   # needed for CREATE INDEX CONCURRENTLY in a migration
```

### 3.9 Fix 2: one query for the page, with a DTO projection

The N+1 comes from loading whole `LedgerEntry` objects, then touching each lazy merchant. The screen needs five values. Ask for exactly those, with the merchant's name joined in, in one query:

```java
public interface LedgerEntryRepository extends JpaRepository<LedgerEntry, Long> {
    @Query("""
            select new com.example.bank.ledger.LedgerEntryResponse(e.id, e.amount, e.description, e.createdAt, m.name)
            from LedgerEntry e left join e.merchant m
            where e.accountId = :accountId
            order by e.createdAt desc, e.id desc""")
    List<LedgerEntryResponse> findHistory(Long accountId, Pageable pageable);
}
```

- **`select new ...LedgerEntryResponse(...)`:** JPQL builds the record straight from the columns, the "query that returns DTOs directly" from lesson 5.4. Selecting only what a screen needs, into a DTO, is called a **DTO projection**.
- **`left join e.merchant m`:** the merchant comes in the same query. `left` keeps an entry even if it has no merchant.
- **`e.id desc`** breaks ties between entries with the same `created_at`, so the order never changes between requests.

The other fix from lesson 5.4 works too: `select e from LedgerEntry e join fetch e.merchant where ...` loads entries and merchants in one query. Use `join fetch` when the code needs the entities themselves. The projection reads fewer columns and gives Hibernate nothing to track.

### 3.10 Fix 3: keyset pagination instead of OFFSET

With the index in place, page 1 is fast. Deep pages aren't. Here's page 50 (`OFFSET 980 ROWS`) with the new index, right after a restart:

```
 Limit  (cost=3816.06..3893.93 rows=20 width=54) (actual time=6.382..6.416 rows=20.00 loops=1)
   Buffers: shared hit=49 read=961
   ->  Index Scan using idx_ledger_account_created on ledger_entry  (cost=0.43..7164.48 rows=1840 width=54) (actual time=0.012..6.363 rows=1000.00 loops=1)
         Index Cond: (account_id = 4521)
 Execution Time: 6.434 ms
```

`rows=1000.00`: PostgreSQL walks 1,000 entries and throws away 980 to return 20. Every page costs more than the one before it. **Keyset pagination** (also called **cursor** pagination) asks for "the 20 entries older than the last one I saw" instead. The index jumps straight there.

The **cursor** is the last entry's `created_at` and `id`, sent back to the app as text:

```java
public record HistoryCursor(Instant createdAt, Long id) {
    public static HistoryCursor of(LedgerEntryResponse last) {
        return new HistoryCursor(last.createdAt(), last.id());
    }

    public static HistoryCursor parse(String text) {     // "2026-12-30T08:59:47Z_2399996"
        String[] parts = text.split("_");
        return new HistoryCursor(Instant.parse(parts[0]), Long.parseLong(parts[1]));
    }

    public String text() {
        return createdAt + "_" + id;
    }
}
```

The repository gets two queries, both with the projection from 3.9:

```java
String SELECT_PAGE = """
        select new com.example.bank.ledger.LedgerEntryResponse(e.id, e.amount, e.description, e.createdAt, m.name)
        from LedgerEntry e left join e.merchant m where e.accountId = :accountId""";

@Query(SELECT_PAGE + " order by e.createdAt desc, e.id desc")
List<LedgerEntryResponse> firstPage(Long accountId, Limit limit);

@Query(SELECT_PAGE + " and (e.createdAt, e.id) < (:createdAt, :id) order by e.createdAt desc, e.id desc")
List<LedgerEntryResponse> pageBefore(Long accountId, Instant createdAt, Long id, Limit limit);
```

- **`(e.createdAt, e.id) < (:createdAt, :id)`** compares both values in order: older entries, or the same time with a smaller id. Hibernate sends it to PostgreSQL as written.
- **`Limit`** is Spring Data's row cap. `Limit.of(20)` adds `fetch first 20 rows only`, with no offset.
- `SELECT_PAGE` is a constant inside the interface, so both queries share one select.

The service picks the query and hands back the next cursor:

```java
@Transactional(readOnly = true)
public HistoryPage history(Long accountId, String cursor) {
    List<LedgerEntryResponse> entries;
    if (cursor == null) {
        entries = ledgerEntryRepository.firstPage(accountId, Limit.of(PAGE_SIZE));
    } else {
        HistoryCursor after = HistoryCursor.parse(cursor);
        entries = ledgerEntryRepository.pageBefore(accountId, after.createdAt(), after.id(), Limit.of(PAGE_SIZE));
    }
    String next = entries.size() < PAGE_SIZE ? null : HistoryCursor.of(entries.getLast()).text();
    return new HistoryPage(entries, next);
}
```

`PAGE_SIZE` is `20`, and `HistoryPage` is `record HistoryPage(List<LedgerEntryResponse> entries, String nextCursor)`. The controller passes `@RequestParam(required = false) String cursor` to `history`. Try it:

```bash
curl -s "localhost:8080/api/accounts/4521/transactions"
```

```
{"entries":[{"id":2400000,"amount":1451.36,"description":"Purchase 2400000","createdAt":"2026-12-30T09:00:00Z","merchant":"Merchant 2964"}, (19 more)],"nextCursor":"2026-12-26T22:40:00Z_2377200"}
```

The app asks for the next page with `?cursor=2026-12-26T22:40:00Z_2377200`, and gets entry `2376000` first, the one right after. Hibernate's SQL for that call:

```sql
select le1_0.id,le1_0.amount,le1_0.description,le1_0.created_at,m1_0.name from ledger_entry le1_0 left join merchant m1_0
on m1_0.id=le1_0.merchant_id where le1_0.account_id=? and (le1_0.created_at,le1_0.id)<(?,?)
order by le1_0.created_at desc,le1_0.id desc fetch first ? rows only
```

One statement per page, with the merchant joined in, and no `offset`. Older app versions still send `?page=`, so keep that path working (the index already made its first pages fast) until they upgrade.

### 3.11 Verify: the same plans, before and after

Run page 50 again, this time as the keyset query Hibernate now sends, with the cursor from page 49 (trimmed):

```
 Limit  (cost=5.12..93.88 rows=20 width=51) (actual time=0.264..0.268 rows=20.00 loops=1)
   Buffers: shared hit=72 read=25
   ->  Incremental Sort  (cost=5.12..4230.21 rows=952 width=51) (actual time=0.263..0.265 rows=20.00 loops=1)
         Sort Key: e.created_at DESC, e.id DESC
         Presorted Key: e.created_at
         ->  Nested Loop Left Join  (cost=0.71..4187.37 rows=952 width=51) (actual time=0.039..0.237 rows=21.00 loops=1)
               ->  Index Scan using idx_ledger_account_created on ledger_entry e  (cost=0.43..3780.15 rows=952 width=46) (actual time=0.032..0.162 rows=21.00 loops=1)
                     Index Cond: ((account_id = 4521) AND (created_at <= '2026-07-08 01:20:00+00'::timestamp with time zone))
                     Filter: (ROW(created_at, id) < ROW('2026-07-08 01:20:00+00'::timestamp with time zone, 1234800))
                     Rows Removed by Filter: 1
               ->  Index Scan using merchant_pkey on merchant m  (cost=0.28..0.43 rows=1 width=21) (actual time=0.003..0.003 rows=1.00 loops=21)
                     Index Cond: (id = e.merchant_id)
 Execution Time: 0.298 ms
```

- **`Index Cond` includes `created_at <=` the cursor:** the index jumps straight to page 50. 21 rows read, not 1,000.
- **`Incremental Sort`** sorts only rows that share one `created_at` by `id`: a tiny sort, never the whole account.
- **`Nested Loop Left Join` with `merchant_pkey`:** each merchant name comes from the primary key index, inside the same query.

| Page | Plan | Pages read | Time |
|---|---|---|---|
| Page 1, before | `Parallel Seq Scan on ledger_entry` | 24,746 | 35.2 ms |
| Page 1, index | `Index Scan using idx_ledger_account_created` | 26 | 0.58 ms |
| Page 50, index and OFFSET | Index Scan, 1,000 rows walked | 1,010 | 6.43 ms |
| Page 50, keyset and join | Index Scan from the cursor, 21 rows | 97 | 0.30 ms |

`pg_stat_statements` agrees. After a reset and another replay, the merchant query is gone, and the history query averages 0.3 ms instead of 264.3 ms.

### 3.12 Verify: the same k6 test passes

The test that failed in 3.2, unchanged, against the fixed lab app:

```bash
k6 run payday-history.js
```

```
    http_req_duration
    ✓ 'p(95)<300' p(95)=7.59ms

    http_req_duration..............: avg=4.69ms min=1.2ms med=4.31ms max=59.14ms p(90)=6.19ms p(95)=7.59ms
    http_req_failed................: 0.00%  0 out of 16561
    http_reqs......................: 16561  233.97315/s
```

p95 from 8.59 s to 7.59 ms, and seven times the throughput (234 requests per second instead of 33) on the same laptop. In production, the history p95 is back at 80 ms on the next payday.

### 3.13 Close the incident with a short write-up

A **postmortem** is the incident's written record: what happened, why, and what changes. It's **blameless**: it names causes and missing guardrails, never a person. Keep it to one page:

| Time | What happened |
|---|---|
| 17:00 | Salary notification sent; history traffic up eight times |
| 17:05 | Alert fires: p95 12.04 s |
| 17:20 | Trace, `pg_stat_statements` and the plan point at a `Seq Scan` on `ledger_entry` |
| 17:31 | `CREATE INDEX CONCURRENTLY` finishes; p95 back under 300 ms by 17:35 |
| Next release | Projection, keyset pagination, migration V42 |

Follow-ups go in as tickets: run `payday-history.js` before every release, add a review check for "new foreign key, no index", and alert on p95 per endpoint.

## 4. Notes app example

The same three fixes fit the Notes app's notebook page from 12.1. 12.3 already added `idx_note_notebook_created ON note (notebook_id, created_at DESC)`. Keyset pages need one new query on `NoteRepository`, with `NoteResponse` (lesson 3.6) as the projection:

```java
// NoteRepository: the 20 notes older than the cursor
@Query("""
        select new com.example.demo.note.NoteResponse(n.id, n.title, n.content, n.createdAt)
        from Note n
        where n.notebook.id = :notebookId and (n.createdAt, n.id) < (:createdAt, :id)
        order by n.createdAt desc, n.id desc""")
List<NoteResponse> pageBefore(Long notebookId, Instant createdAt, Long id, Limit limit);
```

| Bank incident | Notes app |
|---|---|
| `idx_ledger_account_created (account_id, created_at DESC)` | `idx_note_notebook_created (notebook_id, created_at DESC)` |
| `LedgerEntryResponse` built by `select new` | `NoteResponse` built by `select new` |
| `HistoryCursor` with `created_at` and `id` | The same cursor shape, for `GET /notebooks/{id}/notes` |
| `payday-history.js` | 12.2's `load.js` |

A notebook with 1,000 notes and a reader scrolling to the end is the same problem at a smaller size.

## 5. Common beginner mistakes

- **Restarting or adding app servers first.** More app copies send more full scans to the same database. Find the slow query first.
- **Making the pool bigger.** The pool was full because queries were slow. More connections means more parallel full scans.
- **A plain `CREATE INDEX` on a busy table.** It blocks writes until it finishes. Use `CONCURRENTLY`.
- **Columns in the wrong order.** `(created_at, account_id)` can't jump to one account. Put the filter column first, the sort column second.
- **A cursor on `created_at` alone.** Two entries with the same time get skipped or repeated. Add `id` as a tie-breaker.
- **A fix by hand, never in a migration.** The next fresh database won't have it. Add it to Flyway with `IF NOT EXISTS`.
- **Calling it fixed without the test.** Re-run the same k6 script and the same plan, and compare.

## 6. Interview corner

### Q1. An endpoint's p95 jumps tenfold at peak traffic. How do you lead the first hour?
- **What it is:** Take ownership in the incident channel, check what changed, then follow the evidence: the trace for the slow step, `pg_stat_statements` for the costliest query, and `EXPLAIN (ANALYZE, BUFFERS)` for why.
- **The goal:** One proven cause and a safe first fix, instead of guesses that add load.
- **Incident example:** The trace showed a 2.71 s ledger query; the plan showed a `Seq Scan on ledger_entry` reading 24,743 pages.

### Q2. Why use `CREATE INDEX CONCURRENTLY` in production?
- **What it is:** It builds the index while inserts, updates and deletes keep running. A plain `CREATE INDEX` blocks writes until it finishes.
- **The goal:** Fix a read problem without causing a write outage.
- **Incident example:** The payday index was built while salary credits and transfers kept flowing. Flyway needed `transactional-lock: false` to run it in a migration.

### Q3. What's wrong with OFFSET pagination on a big table?
- **What it is:** The database still finds every skipped row, then throws it away. Page 50 walks 1,000 rows to return 20.
- **The goal:** Constant cost per page: keyset pagination continues from a cursor, using the index.
- **Incident example:** Page 50 took 6.43 ms and 1,010 pages with OFFSET, and 0.30 ms with a `(created_at, id)` cursor.

### Q4. How do you remove an N+1 on a read-only screen?
- **What it is:** Load the related data in the same query: a DTO projection with a join, or a `join fetch`.
- **The goal:** One query per page instead of 1 + N.
- **Incident example:** 38,497 merchant lookups for 2,411 pages became zero, with `select new LedgerEntryResponse(...)` and `left join e.merchant m`.

## 7. Quick recap

- Alert, Diagnose, Fix, Verify: start from the alert, collect evidence, fix the safest big win first, and prove it with the same plan and test.
- A full pool can be a symptom. The trace shows whether slow queries are holding the connections.
- PostgreSQL doesn't index foreign keys; `Seq Scan` plus a big `read=` count is the sign.
- `CREATE INDEX CONCURRENTLY` keeps writes flowing; in Flyway, set `transactional-lock: false`.
- Keyset (cursor) pagination keeps every page as cheap as the first; a DTO projection or `join fetch` ends the N+1.

## 8. Next up

This incident was slow reads. [12.5 Lead incident #2: the fund transfer deadlock and pool exhaustion outage](05-lead-incident-transfer-deadlock.md) is about writes: transfers freeze the whole service, even screens that never touch a transfer, and the database starts killing transactions.
