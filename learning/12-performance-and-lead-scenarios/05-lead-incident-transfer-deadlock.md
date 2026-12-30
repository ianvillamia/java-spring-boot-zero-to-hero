# 12.5 Lead incident #2: the fund transfer deadlock and pool exhaustion outage

> Builds on: [12.4 Lead incident #1: the payday 5:00 PM transaction history slowdown](04-lead-incident-payday-slowdown.md) for the bank and its lab, and [12.3 Finding the bottleneck: observability, EXPLAIN ANALYZE and thread dumps](03-finding-the-bottleneck.md) for every tool. It also reuses the pool from [8.2 Performance: connection pools, thread pools, virtual threads](../08-senior/02-performance-pools-virtual-threads.md), locks and idempotency from [8.3 Concurrency and data consistency](../08-senior/03-concurrency-and-consistency.md), and timeouts from [8.5 Spring Cloud](../08-senior/05-spring-cloud.md).

### Prerequisite check: the transfer tables

Same fictional Philippine retail bank, same `bank-db` container from 12.4. Transfers need one more table. Save this as `bank-transfers.sql`:

```sql
CREATE TABLE fund_transfer (
  id              bigserial PRIMARY KEY,
  from_account_id bigint NOT NULL REFERENCES account (id),
  to_account_id   bigint NOT NULL REFERENCES account (id),
  amount          numeric(19,2) NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now()
);
```

```bash
docker exec -i bank-db psql -U bank -d bank < bank-transfers.sql
```

```
CREATE TABLE
```

Every `account` row starts with a balance of 50,000. The lab app for this lesson calls two outside services, a fraud check and an SMS gateway. For the lab, both are small fake servers that answer after 1.2 s and 0.8 s, the way the real ones did on the day.

## 1. What it is

It's the 15th, the mid-month payday, at noon. Salaries are in, and people pay each other back for rent, bills and lunch. At 12:04, two alerts land in the team's channel at once:

```text
[FIRING:1] Transfer p95 above 2 s
Value: A=31.2
[FIRING:1] Balance error rate above 1%
Value: A=0.24
```

`POST /api/transfers` takes 31 seconds. Worse, `GET /api/balances`, the home screen that never touches a transfer, fails for one customer in four. The whole service looks frozen. This lesson runs the incident the same way as 12.4: **Alert, Diagnose, Fix, Verify**, with the same tools.

## 2. Why it matters

This outage has two causes that hide behind each other:

- **Pool exhaustion:** every pooled connection is busy, so every request that needs the database waits, transfer or not.
- **Deadlocks:** two transfers lock the same two accounts in opposite orders, and PostgreSQL has to cancel one.

Fix only one and the outage comes back. And with money involved, a failed or retried transfer can mean a customer charged twice. A lead needs proof for each cause, and a fix for each.

## 3. How it works

### 3.1 Alert: transfers freeze, and balances fail too

The dashboard at 12:10, next to 12:00:

```text
 Panel                                              12:00     12:10
 p95 POST /api/transfers                            0.31 s    31.2 s
 p95 GET /api/balances                              0.01 s    29.9 s
 hikaricp_connections_active                        3         10
 hikaricp_connections_pending                       0         189
 hikaricp_connections_acquire_seconds_max           0.002     30.004
 tomcat_threads_busy_threads                        14        200
```

`hikaricp_connections_active` sits at 10/10, and `hikaricp_connections_pending` is 189: far above 150, and climbing. `acquire_seconds_max` at 30.004 means requests wait the full 30-second `connection-timeout` from lesson 8.2, then fail. All 200 Tomcat threads are taken.

The first five minutes, as in 12.4: say you're leading, ask what changed, tell support. No deploy today. But the fraud service's own dashboard shows its p95 went from 0.15 s to 1.21 s at noon. That's a clue, not yet a cause.

### 3.2 Diagnose: why do balances fail?

The balance errors in the app's log name the pool:

```
org.springframework.transaction.CannotCreateTransactionException: Could not open JPA EntityManager for transaction
java.sql.SQLTransientConnectionException: HikariPool-1 - Connection is not available, request timed out after 30004ms (total=10, active=10, idle=0, waiting=189)
```

`GET /api/balances` runs one tiny query in a `@Transactional(readOnly = true)` method. It needs a connection for a millisecond, and the pool has none to give for 30 seconds. The app has one pool, so one slow feature can starve every other feature. The question is the same as in 12.3: **who holds the 10 connections?**

### 3.3 Diagnose: replay the spike with k6

Reproduce it first, as in 12.4. This k6 test (12.2) mixes the two calls: each user sends a transfer, then checks a balance. Save it as `perf/transfer-spike.js`:

```javascript
import http from 'k6/http';
import { check, sleep } from 'k6';
export const options = {
  stages: [{ duration: '10s', target: 10 }, { duration: '10s', target: 200 }, { duration: '40s', target: 200 }, { duration: '10s', target: 0 }],
  thresholds: { 'http_req_duration{name:balance}': ['p(95)<200'], http_req_failed: ['rate<0.01'] },
};

export default function () {
  const from = 1001 + Math.floor(Math.random() * 20);            // accounts 1001 to 1020
  const to = from % 2 === 0 ? from - 1 : from + 1;                // pairs: 1001 <-> 1002, 1003 <-> 1004, and so on
  const params = { headers: { 'Content-Type': 'application/json', 'Idempotency-Key': `${__VU}-${__ITER}` }, tags: { name: 'transfer' } };
  check(http.post('http://localhost:8080/api/transfers', JSON.stringify({ fromId: from, toId: to, amount: 100 }), params), { 'transfer is 200': (r) => r.status === 200 });
  check(http.get(`http://localhost:8080/api/balances?accountId=${from}`, { tags: { name: 'balance' } }), { 'balance is 200': (r) => r.status === 200 });
  sleep(1);
}
```

- **The stages are a spike:** 10 users, then 200 within ten seconds (12.2).
- **`Math.floor`** rounds down, so `from` is 1001 to 1020. `from % 2 === 0` is true for even ids, which makes ten pairs of accounts that pay each other back, in both directions.
- **`Idempotency-Key`** is sent already; today's code ignores it.

```bash
k6 run transfer-spike.js
```

```
    http_req_duration{name:balance}
    ✗ 'p(95)<200' p(95)=29.86s

    http_req_failed
    ✗ 'rate<0.01' rate=24.56%

    ✗ transfer is 200
      ↳  55% — ✓ 227 / ✗ 179
    ✗ balance is 200
      ↳  95% — ✓ 378 / ✗ 18

    http_req_failed................: 24.56% 197 out of 802
```

The lab freezes like production: balance p95 29.86 s, and almost half the transfers fail.

### 3.4 Diagnose: who holds the connections? `jstack`

Take a thread dump halfway through the replay, and count (12.3):

```bash
jstack 61022 > dump.txt
grep -c "HikariPool.getConnection(HikariPool.java:160)" dump.txt
grep -c "FraudClient.check(FraudClient.java" dump.txt
grep -c "SmsClient.sendReceipt(SmsClient.java" dump.txt
```

```
188
6
4
```

188 Tomcat threads are parked in `HikariPool.getConnection`, waiting. And 6 + 4 = 10 threads are inside HTTP calls to the fraud service and the SMS gateway: one per pooled connection. Here's one of the 6, trimmed:

```
"http-nio-8080-exec-86" #197 [130307] daemon prio=5 os_prio=31 cpu=3.76ms elapsed=22.53s tid=0x0000007c982e4e00 nid=130307 waiting on condition  [0x0000007100e1b000]
   java.lang.Thread.State: WAITING (parking)
	at java.util.concurrent.CompletableFuture.get(java.base@21.0.13.1/CompletableFuture.java:2072)
	at org.springframework.http.client.JdkClientHttpRequest.executeInternal(JdkClientHttpRequest.java:126)
	at org.springframework.web.client.DefaultRestClient$DefaultResponseSpec.toBodilessEntity(DefaultRestClient.java:850)
	at com.example.bank.transfer.FraudClient.check(FraudClient.java:16)
	at com.example.bank.transfer.TransferService.transfer(TransferService.java:23)
	at org.springframework.transaction.interceptor.TransactionInterceptor.invoke(TransactionInterceptor.java:130)
	at com.example.bank.transfer.TransferService$$SpringCGLIB$$0.transfer(<generated>)
```

- **`FraudClient.check`** is waiting for the fraud service's answer, through `RestClient` (lesson 8.5).
- **`TransactionInterceptor` below it:** the call happens inside a `@Transactional` method, so this thread holds a pooled connection the whole time.
- **`WAITING (parking)`, with no time limit:** nobody set a read timeout. If the fraud service never answers, this thread never comes back.

### 3.5 Diagnose: the trace shows the trap

In Grafana, **Explore**, **Tempo**, open a slow `POST /api/transfers`. The waterfall:

```text
 trace 9a1f3c7d2e8b4f60a5c1d7e9b3f2a8c4                0 s                                 31.18 s
 http post /api/transfers                              ├──────────────────────────────────┤  31.18 s   500
   connection          (acquired at +28.95 s)                                      ├───────┤  2.23 s
     query             select from account for update                              ┤          0.6 ms
     http post         fraud-service /fraud/checks                                 ├────┤     1.21 s
     query             select from account for update                                   ├──┤  1.02 s
```

- **`acquired at +28.95 s`:** this transfer waited 29 seconds for a connection, like the balance calls.
- **`http post fraud-service` sits inside the `connection` bar:** an outside HTTP call, trapped inside the transaction.
- **The second `for update` takes 1.02 s, then the request fails with 500.** Searching the logs for the trace id says why:

```
{"@timestamp":"2026-12-15T04:10:41.902Z","log":{"level":"WARN","logger":"org.hibernate.orm.jdbc.error"},"process":{"pid":1,"thread":{"name":"http-nio-8080-exec-8"}},"service":{"name":"bank-api","node":{}},"message":"ERROR: deadlock detected","traceId":"9a1f3c7d2e8b4f60a5c1d7e9b3f2a8c4","spanId":"6e0c63257de34c92","ecs":{"version":"8.11"}}
```

The same `"traceId"` as the waterfall. The customer saw `org.springframework.dao.CannotAcquireLockException`, Spring's wrapper for it, as a 500.

### 3.6 Diagnose: the code under the trace

Here's today's transfer, as the dump and the trace describe it:

```java
@Transactional
public TransferResponse transfer(TransferRequest request) {
    Account from = accountRepository.lockById(request.fromId());   // row lock on the sender
    from.withdraw(request.amount());
    fraudClient.check(request);                                     // HTTP call, connection still held
    Account to = accountRepository.lockById(request.toId());       // row lock on the receiver
    to.deposit(request.amount());
    FundTransfer saved = fundTransferRepository.save(new FundTransfer(null, request));
    TransferResponse response = TransferResponse.from(saved);
    smsClient.sendReceipt(response);                                // HTTP call, connection still held
    return response;
}
```

`lockById` is a native query on `AccountRepository`: `@Query(value = "SELECT * FROM account WHERE id = :id FOR UPDATE", nativeQuery = true)`. **`nativeQuery = true`** sends the SQL to PostgreSQL as written, instead of JPQL. `FOR UPDATE` locks the row until commit (lesson 8.3).

Each transfer holds a connection for 1.2 s of fraud check plus 0.8 s of SMS. Ten connections then serve at most five transfers a second, and noon brought far more. And the sender's row stays locked during the fraud call.

### 3.7 Diagnose: `pg_stat_activity` and `pg_locks`

The database side, during the replay, with 12.3's queries (`left(query, 46)`, sorted by `xact_start`):

```
 pid |        state        | wait_event_type |  wait_event   |    xact_age     |                     query
-----+---------------------+-----------------+---------------+-----------------+------------------------------------------------
 143 | active              | Lock            | transactionid | 00:00:02.505381 | SELECT * FROM account WHERE id = $1 FOR UPDATE
 147 | active              | Lock            | transactionid | 00:00:01.297843 | SELECT * FROM account WHERE id = $1 FOR UPDATE
 141 | active              | Lock            | transactionid | 00:00:01.289042 | SELECT * FROM account WHERE id = $1 FOR UPDATE
 149 | idle in transaction | Client          | ClientRead    | 00:00:00.90669  | SELECT * FROM account WHERE id = $1 FOR UPDATE
 146 | idle in transaction | Client          | ClientRead    | 00:00:00.476354 | SELECT * FROM account WHERE id = $1 FOR UPDATE
 144 | idle in transaction | Client          | ClientRead    | 00:00:00.291333 | SELECT * FROM account WHERE id = $1 FOR UPDATE
 150 | idle in transaction | Client          | ClientRead    | 00:00:00.096777 | SELECT * FROM account WHERE id = $1 FOR UPDATE
 145 | idle in transaction | Client          | ClientRead    | 00:00:00.077768 | SELECT * FROM account WHERE id = $1 FOR UPDATE
 148 | idle in transaction | Client          | ClientRead    | 00:00:00.077297 | SELECT * FROM account WHERE id = $1 FOR UPDATE
 151 | idle in transaction | Client          | ClientRead    | 00:00:00.07083  | SELECT * FROM account WHERE id = $1 FOR UPDATE
(10 rows)
```

- **10 sessions: the whole pool.** Seven are `idle in transaction`: they hold a lock and wait for the app, which is busy with an HTTP call. The database itself is doing almost nothing.
- **Three are `active` on a `Lock`:** they wait for an account row that another transfer locked.

```
 pid |   locktype    |   mode    | granted | blocked_by
-----+---------------+-----------+---------+------------
 143 | transactionid | ShareLock | f       | {144}
 141 | transactionid | ShareLock | f       | {147}
 147 | transactionid | ShareLock | f       | {141}
(3 rows)
```

Read `blocked_by`: 143 waits for 144, which is `idle in transaction`, in an HTTP call. And 141 waits for 147 while 147 waits for 141: a circle. Neither can ever finish. That's a deadlock, caught a second before PostgreSQL breaks it.

### 3.8 Diagnose: `deadlock detected` in the PostgreSQL log

PostgreSQL checks for circles after a second of waiting (its `deadlock_timeout`), cancels one transaction, and writes both sides to its log (12.3). `--since 5m` keeps only the last five minutes:

```bash
docker logs --since 5m bank-db 2>&1 | grep -c "deadlock detected"
docker logs --since 5m bank-db 2>&1 | grep -A4 "deadlock detected"
```

```
62
2026-12-28 01:54:39.693 UTC [149] ERROR:  deadlock detected
2026-12-28 01:54:39.693 UTC [149] DETAIL:  Process 149 waits for ShareLock on transaction 976; blocked by process 151.
	Process 151 waits for ShareLock on transaction 970; blocked by process 149.
	Process 149: SELECT * FROM account WHERE id = $1 FOR UPDATE
	Process 151: SELECT * FROM account WHERE id = $1 FOR UPDATE
```

62 deadlocks in one replay. Both statements are the same `lockById`, so the order of the calls is the problem. A transfer from account A to account B locks A, then B. A transfer back from B to A locks B, then A:

```text
 time    transfer A -> B (1001 to 1002)           transfer B -> A (1002 to 1001)
 0.0 s   locks 1001                               locks 1002
 0.1 s   calls the fraud service (1.2 s)          calls the fraud service (1.2 s)
 1.3 s   wants 1002: waits for B -> A             wants 1001: waits for A -> B
 2.3 s   PostgreSQL: deadlock detected. One transaction is cancelled; the other goes on.
```

The fraud call sits between the two locks, so the window for this is 1.2 seconds wide. Support adds one more report: a few customers were charged twice. Their app timed out, they tapped Send again, and both transfers went through.

### 3.9 Fix 1: move HTTP calls out of the transaction

The evidence names four problems. The first one, and the biggest: no outside call inside a transaction. Split the work in two. `TransferService` loses `@Transactional` and only orchestrates:

```java
// TransferService: no @Transactional here
public TransferResponse transfer(String idempotencyKey, TransferRequest request) {
    fraudClient.check(request);                                                  // no transaction, no connection
    TransferResponse response = transferLedger.move(idempotencyKey, request);    // short: lock, move, commit
    smsClient.sendReceipt(response);                                             // after the commit
    return response;
}
```

The database work moves to `TransferLedger`, a separate `@Service` with a short `@Transactional` method (Fix 2 shows it). It must be a separate bean: a call to a method on the same object skips the transaction proxy (lesson 6.1), and the method would run with no transaction at all.

`SmsClient.sendReceipt` also gets `@Async` (lesson 6.6, with `@EnableAsync` on the main class). The receipt then goes out on another thread, and the customer doesn't wait 0.8 s for it. A connection is now held for milliseconds, not two seconds.

### 3.10 Fix 2: lock both accounts in one fixed order

Lesson 8.3's rule: when you lock two rows, always lock the smaller id first. Ask for both accounts in one query, sorted by id:

```java
// AccountRepository
@Query(value = "SELECT * FROM account WHERE id IN (:id1, :id2) ORDER BY id FOR UPDATE", nativeQuery = true)
List<Account> lockBothInIdOrder(Long id1, Long id2);
```

PostgreSQL's plan shows how it locks. `COSTS OFF` hides the estimates:

```bash
docker exec bank-db psql -U bank -d bank -c "EXPLAIN (COSTS OFF) SELECT * FROM account WHERE id IN (1002, 1001) ORDER BY id FOR UPDATE;"
```

```
 LockRows
   ->  Index Scan using account_pkey on account
         Index Cond: (id = ANY ('{1002,1001}'::bigint[]))
```

The primary key index hands rows over in id order, and `LockRows` locks each one as it arrives. Whether the request says 1002 then 1001, or 1001 then 1002, account 1001 is always locked first. No sort step is needed.

Now `TransferLedger`, the short transaction, with the idempotency check from Fix 3:

```java
@Transactional
public TransferResponse move(String idempotencyKey, TransferRequest request) {
    Optional<FundTransfer> done = fundTransferRepository.findByIdempotencyKey(idempotencyKey);
    if (done.isPresent()) return TransferResponse.from(done.get());      // a retry: change nothing
    Map<Long, Account> locked = accountRepository.lockBothInIdOrder(request.fromId(), request.toId()).stream()
            .collect(Collectors.toMap(Account::getId, account -> account));
    locked.get(request.fromId()).withdraw(request.amount());
    locked.get(request.toId()).deposit(request.amount());
    FundTransfer saved = fundTransferRepository.saveAndFlush(new FundTransfer(idempotencyKey, request));
    return TransferResponse.from(saved);
}
```

`Collectors.toMap` turns the two locked rows into a map by id, so the code finds the sender and the receiver whatever order they came in. Try opposite orders by hand, in two psql sessions:

```sql
BEGIN;
SELECT id, balance FROM account WHERE id IN (1001, 1002) ORDER BY id FOR UPDATE;   -- session 1: A -> B
```

```sql
BEGIN;
SELECT id, balance FROM account WHERE id IN (1002, 1001) ORDER BY id FOR UPDATE;   -- session 2: B -> A, waits
```

`pg_locks` shows session 2 waiting on session 1, with nobody waiting on session 2. No circle:

```
 pid |   locktype    |   mode    | granted | blocked_by
-----+---------------+-----------+---------+------------
 178 | transactionid | ShareLock | f       | {171}
(1 row)
```

Type `COMMIT;` in session 1, and session 2 gets its rows. It waited its turn instead of deadlocking.

### 3.11 Fix 3: an idempotency key with a UNIQUE constraint

A retried transfer must not move money twice. Lesson 8.3's **idempotency key** solves it: the app sends a unique key per transfer, and repeats it on every retry. The server stores each key once, under a `UNIQUE` constraint. Two migrations, the second alone in its file like 12.4's V42:

```sql
-- V43__fund_transfer_idempotency_key.sql
ALTER TABLE fund_transfer ADD COLUMN idempotency_key varchar(64);
```

```sql
-- V44__unique_idempotency_key.sql
CREATE UNIQUE INDEX CONCURRENTLY uq_fund_transfer_idempotency_key ON fund_transfer (idempotency_key);
```

- **A unique index enforces `UNIQUE`:** a second row with the same key is refused by the database itself.
- **The column allows `NULL`,** so old transfers without a key still fit. PostgreSQL never counts two `NULL` values as equal.
- **`CONCURRENTLY`** (12.4) keeps transfers flowing while the index builds.

The controller reads the header with `@RequestHeader("Idempotency-Key") String idempotencyKey`, as in lesson 8.3. A retry finds its transfer in `move` and returns it unchanged. Two copies arriving at the same instant both pass the check, but the second insert fails on the unique index. Map that `DataIntegrityViolationException` to `409 Conflict` in `GlobalExceptionHandler` (lesson 3.8).

### 3.12 Fix 4: timeouts everywhere

A missing timeout turned one slow partner into a frozen service. Set every wait explicitly:

```yaml
spring:
  datasource:
    hikari:
      maximum-pool-size: 10      # unchanged: the pool was never too small
      connection-timeout: 2000   # wait at most 2 s for a connection, then fail fast (default 30000)
  http:
    clients:
      connect-timeout: 1s        # lesson 8.5
      read-timeout: 2s           # the fraud check gives up after 2 s instead of waiting forever
```

In the lab, with the fake fraud service slowed to 5 seconds, a transfer now fails after 2.03 s with `java.net.http.HttpTimeoutException: Request cancelled`. That's a clean, fast "try again" for one transfer, and no thread waits forever.

Decide what each failure means. A fraud check that times out **refuses** the transfer: no money moves unchecked. A receipt SMS that times out is logged and dropped, since the money already moved. A bigger pool would only have parked more connections on HTTP calls, as 12.3 showed with `Thread.sleep`.

### 3.13 Verify: zero deadlocks and zero timeouts under the same spike

The same `transfer-spike.js` from 3.3, unchanged, with the fixed code and the same slow partners:

```bash
k6 run transfer-spike.js
docker logs --since 5m bank-db 2>&1 | grep -c "deadlock detected"
```

```
    http_req_duration{name:balance}
    ✓ 'p(95)<200' p(95)=8.57ms

    http_req_failed
    ✓ 'rate<0.01' rate=0.00%

    ✓ transfer is 200
    ✓ balance is 200

      { name:balance }.............: avg=5.64ms  min=513µs med=2.01ms   max=547.53ms p(90)=5.2ms p(95)=8.57ms
    http_req_failed................: 0.00%  0 out of 9244
    http_reqs......................: 9244   129.263234/s
0
```

- **`http_req_failed` 0.00%:** 4,622 transfers and 4,622 balance checks, no errors. Before: 24.56%.
- **Balance p95 8.57 ms**, down from 29.86 s.
- **`0` deadlocks** in the PostgreSQL log, down from 62.

During the run, `hikaricp_connections_pending` stays at 0, and the longest wait for a connection is 25 ms. A thread dump finds no thread in `HikariPool.getConnection`, and `pg_locks` with `NOT granted` returns `(0 rows)`.

### 3.14 Close the incident with a short write-up

The blameless postmortem, as in 12.4:

| Time | What happened |
|---|---|
| 12:00 | The fraud service slows from 0.15 s to 1.21 s |
| 12:04 | Alerts: transfer p95 above 2 s, balance errors above 1% |
| 12:20 | Pool at 10/10 with 189 pending; `jstack` finds every connection held during HTTP calls |
| 12:35 | `pg_locks` and the PostgreSQL log show deadlocks from opposite lock orders |
| Hotfix release | HTTP outside `@Transactional`, ordered locks, idempotency key, timeouts |

Follow-ups: a code review rule ("no HTTP call inside `@Transactional`"), an alert on `hikaricp_connections_pending` above 0 for one minute, and `transfer-spike.js` in every release check.

## 4. Notes app example

The Notes app has the same two traps, at a smaller size. Merging note 4 into note 9 locks two notes (lesson 8.3), and a notification goes out after a note is saved (lesson 8.5). The fixed shape of both:

```java
// NoteRepository: lock both notes, smallest id first
@Query(value = "SELECT * FROM note WHERE id IN (:id1, :id2) ORDER BY id FOR UPDATE", nativeQuery = true)
List<Note> lockBothInIdOrder(Long id1, Long id2);
```

| Bank incident | Notes app |
|---|---|
| `FraudClient.check` inside `@Transactional` | 12.3's `Thread.sleep(500)` inside `newestInNotebook` |
| `lockById` twice, in request order | Merging two notes, locking them in request order |
| `lockBothInIdOrder` | The same query on `NoteRepository` |
| `Idempotency-Key` on `fund_transfer` | Lesson 8.3's `Idempotency-Key` on `POST /notes/1/like` |
| `transfer-spike.js` | 12.2's `spike.js` |

## 5. Common beginner mistakes

- **Making the pool bigger.** The connections were parked on HTTP calls. Twenty would park on HTTP calls too, and hold twice as many row locks.
- **HTTP calls inside `@Transactional`.** A connection and its row locks are held for as long as the slowest partner takes.
- **No read timeout.** The default waits forever. Set `read-timeout` on every outside call.
- **A 30-second `connection-timeout` during an outage.** Requests pile up for 30 seconds each. A short timeout fails fast and frees threads.
- **Locking rows in request order.** `A -> B` and `B -> A` deadlock. Lock in one fixed order, by id.
- **Moving the transactional method into the same class.** A call on `this` skips the proxy, and nothing runs in a transaction.
- **An idempotency check without a `UNIQUE` constraint.** Two copies at the same instant both pass the lookup.

## 6. Interview corner

### Q1. Unrelated endpoints time out when one feature is slow. What do you check first?
- **What it is:** The connection pool: `hikaricp_connections_active` at the maximum and `hikaricp_connections_pending` above zero, then a `jstack` dump to see what the holders are doing.
- **The goal:** Find who keeps the connections, since every feature shares one pool.
- **Incident example:** 188 threads waited in `HikariPool.getConnection` while all 10 holders sat in fraud and SMS calls inside `@Transactional`.

### Q2. Why shouldn't you call another service inside `@Transactional`?
- **What it is:** The transaction holds a pooled connection, and any row locks, until it commits. The HTTP call's whole duration is added to that.
- **The goal:** Keep transactions short: call partners before or after, and keep only database work inside.
- **Incident example:** A 1.2 s fraud check and a 0.8 s SMS inside the transaction limited ten connections to about five transfers a second.

### Q3. How do you prevent deadlocks when one transaction locks two rows?
- **What it is:** Always lock in the same order, for example ascending id, with one query like `SELECT * FROM account WHERE id IN (:id1, :id2) ORDER BY id FOR UPDATE`.
- **The goal:** The second transaction waits its turn instead of forming a circle.
- **Incident example:** 62 deadlocks in the replay before the fix, 0 after.

### Q4. How does an idempotency key stop double transfers?
- **What it is:** The client sends one unique key per transfer and repeats it on retries. The server stores it under a `UNIQUE` constraint and returns the stored result for a repeat.
- **The goal:** A retry after a timeout can never move money twice.
- **Incident example:** `CREATE UNIQUE INDEX CONCURRENTLY uq_fund_transfer_idempotency_key` plus a lookup in `TransferLedger.move`.

## 7. Quick recap

- A full pool starves every feature. `jstack` and `pg_stat_activity` show who holds the connections and what they're waiting for.
- `idle in transaction` sessions mean the app holds connections while doing something else, often an HTTP call.
- Opposite lock orders (`A -> B` and `B -> A`) cause `deadlock detected`. Lock by ascending id in one query.
- Keep `@Transactional` methods short; put HTTP calls outside, with read and connection timeouts.
- An idempotency key under a `UNIQUE` constraint makes retries safe. Prove it all with the same k6 spike: 0.00% failed, 0 deadlocks.

## 8. Next up

That's the end of Part 12, and of the course's main path. You've load tested the Notes app, found its bottlenecks with real tools, and led two incidents from the first alert to the proof.

Take the **Part 12 Quiz**, the row right after this lesson, to check what stuck. The Identification quiz in Practice mode has Part 12 terms too.
