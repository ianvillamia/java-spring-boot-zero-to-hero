// Source for questions/hard.json. Edit here, then run: npm run questions
// Part 8 plus the deepest, most interview-heavy topics from parts 5, 6, 7 and 9.
export default {
  level: 'hard',
  title: 'Hard',
  parts: ['08-senior', '05-data', '06-mid-level', '07-java-concurrency', '09-testing'],
  concepts: [
    // ---------------- Deep topics from part 5 ----------------
    {
      conceptId: 'hard-fetch-strategies',
      topic: 'Fetch strategies, Open Session in View and paging',
      source: '05-data/04-n-plus-one-lazy-eager.md',
      questions: [
        'Why should a team turn off spring.jpa.open-in-view, and what are the trade-offs between JOIN FETCH, @EntityGraph, batch fetching and DTO projections? Include what goes wrong when you combine a collection fetch join with paging.',
        'A senior reviewer rejects a PR that fixes a LazyInitializationException by switching Account.owner to EAGER and leaving open-in-view on. Explain their reasoning and what you would do instead, including the paging trap.',
        'You need a paged admin list of customers with their accounts. Walk through the options for loading the accounts efficiently, which ones break with paging, and why the bank keeps Open Session in View off.',
      ],
      keyPoints: [
        'Open Session in View (on by default) keeps the persistence context open for the whole request, so lazy queries fire from controllers and JSON writing where nobody sees them, and connections can be held longer',
        'EAGER hides one error but loads too much on every query and cannot be switched off per query; keep relationships lazy and load per query',
        'JOIN FETCH and @EntityGraph load the relation in the same query; batch fetching (default_batch_fetch_size) loads lazy data for many parents with IN (...); DTO projections select only needed columns with no entities',
        'A collection fetch join with paging returns one row per child, so Hibernate loads all rows and pages in memory (with a warning); fetch-joining several collections multiplies rows',
        'Safer paging: page the parents first, then load children with batch fetching or a second "where owner.id in :ids" query, or use a DTO projection that pages cleanly',
      ],
      modelAnswer: {
        whatItIs:
          'Fetch strategy is the choice of how related data gets loaded for one query. Open Session in View keeps the persistence context open until the response is written, so lazy loading can happen anywhere. The real options are fetch joins, entity graphs, batch fetching and DTO projections, each with limits.',
        goal:
          'Keep every query visible in the service layer, load exactly what each screen needs, and avoid the hidden costs: surprise queries in the web layer, connections held too long, and in-memory paging over whole tables.',
        bankingExample:
          'The bank sets spring.jpa.open-in-view: false and default_batch_fetch_size: 50, and keeps Account.owner LAZY. For a paged admin list it pages customers with a plain query, then loads their accounts through batch fetching, or uses the CustomerAccountSummary projection. "left join fetch c.accounts" with a Pageable would load every row and page in memory.',
      },
    },
    {
      conceptId: 'hard-propagation',
      topic: 'Transaction propagation and rollback-only',
      source: '05-data/03-transactions.md',
      questions: [
        'Explain REQUIRED versus REQUIRES_NEW propagation. When would you use REQUIRES_NEW in a bank, what are its risks, and what is UnexpectedRollbackException?',
        'The bank must keep an audit row for every transfer attempt, even when the transfer fails and rolls back. Design this with Spring transactions and explain exactly what happens step by step, plus the pitfalls.',
        'An outer @Transactional method calls another bean\'s @Transactional method, which throws; the outer method catches the exception and returns normally, yet the commit fails. Explain why, and how REQUIRES_NEW behaves differently.',
      ],
      keyPoints: [
        'REQUIRED (default) joins the current transaction or starts one, so inner and outer work commit or roll back together',
        'If an inner REQUIRED method throws, the shared transaction is marked rollback-only; catching it in the outer method still ends with UnexpectedRollbackException at commit',
        'REQUIRES_NEW pauses the current transaction and runs a separate one that commits or rolls back on its own',
        'Use case: an audit log of transfer attempts that must survive the transfer\'s rollback (AuditLogService.recordTransferAttempt with REQUIRES_NEW)',
        'Risks: it needs a second connection while the first is held (pool exhaustion under load), and it must be in a different bean or self-invocation skips the proxy',
      ],
      modelAnswer: {
        whatItIs:
          'Propagation decides what a @Transactional method does when a transaction is already running. REQUIRED joins it, so everything is one unit; REQUIRES_NEW suspends it and runs its own independent transaction on a second connection.',
        goal:
          'Normally keep one business action in one shared transaction, and only split out work that must be saved no matter what happens to the outer work, while understanding rollback-only and the connection cost.',
        bankingExample:
          'TransferService.transfer starts T1 and calls AuditLogService.recordTransferAttempt, marked REQUIRES_NEW, which runs T2 on a second connection and commits the audit row. Then withdraw throws InsufficientFundsException and T1 rolls back, but the audit row stays. If the audit method lived in TransferService itself, this.recordTransferAttempt would skip the proxy and join T1.',
      },
    },
    {
      conceptId: 'hard-expand-contract',
      topic: 'Zero-downtime schema changes',
      source: '05-data/05-flyway-migrations.md',
      questions: [
        'How do you rename a column in production with no downtime, given that old and new versions of the app run side by side during a rolling deployment?',
        'A developer writes one Flyway migration that renames customers.full_name to name and ships it with the code change. During the rolling update, customer screens start failing. Explain why and describe the safe way.',
        'Explain the expand and contract pattern, why rolling updates make it necessary, and what other migration habits keep a live banking database safe.',
      ],
      keyPoints: [
        'During a rolling update old and new app copies run at the same time against the same database, so a schema change must work for both',
        'Expand: add the new column (keep the old one) and copy the data; both versions still work',
        'Switch: release code that uses the new column; Contract: drop the old column in a later migration once no running code uses it',
        'Each step is its own migration, often in separate releases; never edit an applied migration, roll forward instead',
        'Other habits: add NOT NULL columns by adding, filling, then constraining; split huge data changes; test migrations on the real engine (PostgreSQL), not H2',
      ],
      modelAnswer: {
        whatItIs:
          'Expand and contract is a way to change a live schema in small, backward-compatible steps: first add the new structure alongside the old, then move the code over, and only later remove the old structure.',
        goal:
          'Let old and new copies of the app run side by side during a deployment without errors, so customers never see a failure caused by a schema change.',
        bankingExample:
          'Renaming customers.full_name to name takes three migrations over two releases: add name and copy full_name into it, release code that reads and writes name, then a later migration drops full_name. A single rename migration would break the old pods still running during the rolling update.',
      },
    },

    // ---------------- Deep topics from part 6 ----------------
    {
      conceptId: 'hard-transactional-pitfalls',
      topic: 'Why @Transactional silently does nothing',
      source: '06-mid-level/01-aop-and-proxies.md',
      questions: [
        'List the situations where @Transactional silently does nothing or does not roll back, and explain the single root cause behind most of them.',
        'In AccountService, deposit() calls this.applyDeposit(), and only applyDeposit is @Transactional. A partial failure leaves the balance changed without a history row. Explain why, list other cases with the same root cause, and give the fixes.',
        'Explain how the @Transactional proxy is created during the bean lifecycle, and use that to explain why self-invocation, private or final methods, objects made with new, and @PostConstruct break transactions.',
      ],
      keyPoints: [
        'Root cause: advice only runs when a call goes through the proxy, which a BeanPostProcessor creates after the bean is built',
        'Self-invocation (this.method()) goes straight to the target, so no transaction starts; fix by annotating the outer public method, moving the method to another bean, or using TransactionTemplate',
        'CGLIB cannot override private or final methods (and a final class cannot be proxied), and an object made with new was never proxied',
        '@PostConstruct runs on the target before the proxy exists; do startup work on ApplicationReadyEvent or with TransactionTemplate',
        'No rollback: checked exceptions commit by default (use rollbackFor), and a caught exception never reaches the proxy; an inner REQUIRED failure marks the transaction rollback-only',
      ],
      modelAnswer: {
        whatItIs:
          '@Transactional is applied by a proxy that Spring puts in front of the bean after it is created. Any call that does not pass through that proxy, or any exception the proxy never sees, means no transaction or no rollback, silently.',
        goal:
          'Know exactly where the transaction boundary is, so a group of money changes is always committed or rolled back together.',
        bankingExample:
          'The controller calls deposit on the proxy, but deposit has no annotation, so this.applyDeposit runs without a transaction. The fix is @Transactional on deposit, or moving applyDeposit to another bean. The same trap appears with a final transfer method, a TransferService made with new, a @Transactional @PostConstruct loader, a checked ReceiptException, or a try/catch that only logs.',
      },
    },

    // ---------------- Deep topics from part 7 ----------------
    {
      conceptId: 'hard-deadlock',
      topic: 'Deadlock and lock ordering',
      source: '07-java-concurrency/04-synchronized-and-locks.md',
      questions: [
        'What is a deadlock, what four conditions must all hold for one to happen, and how do you prevent it? Use a transfer between two accounts as the example.',
        'Two transfers, ACC-1001 to ACC-1002 and ACC-1002 to ACC-1001, run at the same moment and both hang forever. Walk through how this happens with locks, how you would detect it in a running app, and two ways to fix it.',
        'Explain why locking "from" then "to" in a transfer can freeze two threads, and how lock ordering and tryLock with a timeout each break the problem.',
      ],
      keyPoints: [
        'A deadlock is two or more threads each holding a lock and waiting for a lock another one holds, in a cycle, so none can continue; nothing crashes, the threads just hang',
        'Four conditions: exclusive locks, hold-and-wait, no taking locks away, and a circular wait; break any one',
        'Lock ordering: every thread takes locks in one global order (for example the smaller account number first), which removes the cycle',
        'Timeouts: tryLock(timeout) lets a thread give up, release what it holds and retry or report "account busy"',
        'Detect it with a thread dump (/actuator/threaddump) showing threads BLOCKED on each other; the same problem and fix apply to database row locks',
      ],
      modelAnswer: {
        whatItIs:
          'A deadlock is a cycle of threads, each holding a lock the next one needs, so all of them wait forever. It needs exclusive locks, hold-and-wait, no preemption and a circular wait at the same time.',
        goal:
          'Break the cycle by design: take locks in one fixed order, or use timeouts so a thread backs off instead of waiting forever.',
        bankingExample:
          'Thread A locks ACC-1001 and waits for ACC-1002 while thread B locks ACC-1002 and waits for ACC-1001. If every transfer locks the smaller account number first, both try ACC-1001 first, one waits holding nothing, and there is no cycle. With ReentrantLock.tryLock(2, SECONDS) the transfer can instead fail with "account busy". A thread dump shows the two threads BLOCKED on each other.',
      },
    },
    {
      conceptId: 'hard-concurrent-hashmap',
      topic: 'HashMap vs ConcurrentHashMap',
      source: '07-java-concurrency/07-hashmap-vs-concurrenthashmap.md',
      questions: [
        'Why is HashMap not thread-safe, how does ConcurrentHashMap stay both safe and fast, and is "if (!map.containsKey(k)) map.put(k, v)" safe on a ConcurrentHashMap?',
        'A daily withdrawal limit is tracked in a map of accountId to amount withdrawn today, shared by all request threads. Explain what goes wrong with HashMap, why switching to ConcurrentHashMap with get-then-put is still broken, and the correct version.',
        'Compare HashMap, Hashtable, Collections.synchronizedMap and ConcurrentHashMap internally, and explain which compound operations ConcurrentHashMap makes atomic and the rules for using them.',
      ],
      keyPoints: [
        'HashMap\'s put, size update and resize are unprotected read-modify-write steps: concurrent writes lose entries, corrupt the size or break a resize, with no visibility guarantee (Java 7 could even loop forever)',
        'Hashtable and synchronizedMap put one lock around every method, so only one thread uses the map at a time, compound actions still need your own lock, and loops need manual locking',
        'ConcurrentHashMap reads without locks, places entries into empty buckets with CAS, locks only one bucket for other writes, shares resize work, and keeps the size in spread-out counters',
        'Each call is safe, but a sequence (containsKey then put, get then put) is still check-then-act; use putIfAbsent, computeIfAbsent, compute or merge',
        'compute functions run while the bucket is locked: keep them short and never touch other keys; no null keys or values; size() is a snapshot; money limits across app copies belong in the database',
      ],
      modelAnswer: {
        whatItIs:
          'HashMap is fast but unprotected, so concurrent writes corrupt it. ConcurrentHashMap is built for many threads: lock-free reads, CAS for empty buckets, a lock on just one bucket for other writes, and atomic compound methods like compute and merge.',
        goal:
          'Share a changing map between threads safely and quickly, remembering that thread-safe calls do not make a sequence of calls thread-safe.',
        bankingExample:
          'With a limit of 2,000.00 and 1,500.00 already withdrawn, two 400.00 withdrawals using getOrDefault then put both read 1,500.00 and both pass. withdrawnToday.compute(accountId, (id, sofar) -> ...) reads, checks and stores in one atomic step per key, so the second one sees 1,900.00 and is refused. In the real bank, the daily total comes from Transaction rows with the account row locked.',
      },
    },
    {
      conceptId: 'hard-completable-future',
      topic: 'CompletableFuture pipelines',
      source: '07-java-concurrency/10-future-and-completablefuture.md',
      questions: [
        'How does CompletableFuture differ from a plain Future? Explain thenApply versus thenCompose, error handling, timeouts, and why you should pass your own executor to supplyAsync.',
        'Design a customer overview that loads the profile and the account list in parallel, falls back to an empty list if accounts fail, never hangs, and still returns 404 for an unknown customer. Explain each piece and the hidden costs.',
        'What goes wrong when a developer calls supplyAsync without an executor for database calls, calls join() right after each supplyAsync, and never sets a timeout? Explain how a correct CompletableFuture pipeline looks.',
      ],
      keyPoints: [
        'A Future can only be waited on with get(); a CompletableFuture lets you attach steps that run on completion (thenApply, thenCompose, thenCombine, allOf), so no thread blocks between steps',
        'thenApply transforms a result; thenCompose chains a step that itself returns a CompletableFuture and flattens it',
        'Errors skip later steps until exceptionally or handle; join() throws CompletionException and get() throws ExecutionException, so unwrap getCause(); orTimeout stops it hanging forever',
        'Without an executor, supplyAsync uses the small JVM-wide common pool meant for CPU work; blocking database or HTTP calls there can starve the whole app',
        'Start all tasks first and wait once at the end; background tasks get their own transaction and no security context, and parallel queries use more connections',
      ],
      modelAnswer: {
        whatItIs:
          'CompletableFuture is a future you can build pipelines with: steps registered with thenApply, thenCompose, thenCombine or exceptionally run when earlier ones complete, and orTimeout limits the wait. supplyAsync should be given an executor sized for blocking work.',
        goal:
          'Run independent slow calls in parallel, combine their results, handle each failure on purpose and never hang a request thread, without starving the common pool.',
        bankingExample:
          'OverviewService starts getCustomer and getAccountsByOwner with supplyAsync(..., overviewPool), adds .exceptionally(ex -> List.of()) to the accounts, combines with thenCombine(accounts, OverviewResponse::new), adds orTimeout(2, SECONDS) and calls join() once. A CustomerNotFoundException arrives wrapped in CompletionException, so it is unwrapped and rethrown for the 404. Each lookup uses its own connection, so measure before parallelizing quick queries.',
      },
    },
    {
      conceptId: 'hard-spring-concurrency',
      topic: 'Concurrency inside a Spring app',
      source: '07-java-concurrency/12-concurrency-in-spring.md',
      questions: [
        'Are Spring singleton beans thread-safe? Explain thread-per-request, what is safe to keep in a singleton field, how ThreadLocal-based context behaves with @Async or CompletableFuture, and whether synchronized can protect balances.',
        'You review a StatementService that keeps a SimpleDateFormat field, a HashMap of last statements, and a currentAccountId field. Find every concurrency bug, explain what customers would see, and show how you would fix it.',
        'Explain where per-request data, per-process state and money state should live in a multi-threaded, multi-instance Spring app, and why the transaction and the logged-in user disappear inside @Async methods.',
      ],
      keyPoints: [
        'Each request runs on one thread (pooled platform or virtual) and all requests share the same singleton beans; Spring does not make them thread-safe',
        'Safe fields: final dependencies, immutable values, thread-safe helpers (DateTimeFormatter, JsonMapper), volatile flags, atomics, ConcurrentHashMap used atomically; unsafe: per-request data, changed HashMaps, SimpleDateFormat',
        'Spring keeps the transaction, security context, current request and MDC in ThreadLocals, so they do not follow work to @Async or executor threads; pass ids as parameters or use a TaskDecorator',
        'Each request loads its own entity objects and the app runs as several processes, so balance races happen on database rows; synchronized only slows one copy and protects nothing',
        'Homes for state: database for money, cache for slow-changing data, atomics and concurrent collections for per-process state, locals and parameters for per-request data',
      ],
      modelAnswer: {
        whatItIs:
          'A Spring web app is multi-threaded: every request runs on its own thread, all of them share the singleton beans, and per-request context like the transaction and user lives in ThreadLocals on that thread.',
        goal:
          'Keep singletons stateless, put each kind of state in the right home, pass context explicitly across threads, and protect money in the database rather than with Java locks.',
        bankingExample:
          'In the reviewed StatementService, SimpleDateFormat garbles dates under load (use DateTimeFormatter), the HashMap loses entries (remove it or use a cache), and currentAccountId lets thread B overwrite thread A so a customer gets someone else\'s transactions (use the parameter). NotificationService receives ids in TransferCompletedEvent and loads data in its own transaction, and "synchronized transfer" would never stop another app copy.',
      },
    },

    // ---------------- Part 8: senior ----------------
    {
      conceptId: 'hard-design-patterns',
      topic: 'Design patterns in everyday Spring code',
      source: '08-senior/01-design-patterns-in-spring.md',
      questions: [
        'Which design patterns do Spring teams use most, and where does Spring already run them for you? Explain Strategy and Observer with a Spring Boot example of each.',
        'NoteService picks a note format with a growing if/else on "PLAIN" and "MARKDOWN", calls an audit logger directly, and calls a vendor spell-check SDK inline. Restructure all three with patterns Spring supports well, and name the patterns already at work when a request reaches NoteService.',
        'Explain Factory, Builder, Repository, Adapter, Proxy, Decorator and Template Method as Spring teams meet them day to day, then show Strategy and Observer in a Spring Boot service, with the common mistakes for each.',
      ],
      keyPoints: [
        'Spring runs Singleton (default bean scope), Proxy (@Transactional, @Cacheable, @Async), Factory (ApplicationContext, @Bean methods), Front Controller (DispatcherServlet), Template Method (JdbcTemplate, TransactionTemplate) and Decorator/Chain (Security filters)',
        'A proxy is a generated subclass such as NoteService$$SpringCGLIB$$0 and only sees calls from outside, so this.method() skips @Transactional; singleton beans are shared, so they stay stateless',
        'Strategy: one NoteFormatter interface, one bean per format named @Component("PLAIN") / @Component("MARKDOWN"), and Spring injects Map<String, NoteFormatter> keyed by bean name, so a new format is one new class',
        'Observer: NoteService calls publishEvent(new NoteCreatedEvent(...)) and a separate @EventListener bean reacts; use @TransactionalEventListener when the reaction must wait for the commit',
        'Factory (NoteResponse.from, @Bean methods), Builder (ResponseEntity, Lombok @Builder), Repository (JpaRepository) and Adapter (a SpellChecker interface over a vendor SDK, wrapped by a TimedSpellChecker decorator); mistakes: unnamed beans, getOrDefault hiding typos, a pattern before a second case exists',
      ],
      modelAnswer: {
        whatItIs:
          'Spring runs Singleton, Proxy, Factory, Front Controller, Template Method and Decorator/Chain for you. Day to day, teams write Strategy, Factory, Builder, Observer, Repository and Adapter themselves, plus a decorator when they need to wrap a client.',
        goal:
          'Keep plumbing out of your services, replace a growing if/else with one class per variant, hide third-party code behind your own interface, and let side effects react to events, so new behavior means adding a class, not editing working code.',
        bankingExample:
          'In the notes app, PlainNoteFormatter is @Component("PLAIN") and MarkdownNoteFormatter is @Component("MARKDOWN"); NoteService injects Map<String, NoteFormatter> and picks one by ?format=. It publishes NoteCreatedEvent and NoteAuditListener logs it, while DispatcherServlet routes POST /notes and a proxy adds the transaction. A SpellChecker interface hides the vendor SDK behind VendorSpellChecker, and TimedSpellChecker decorates it.',
      },
    },
    {
      conceptId: 'hard-connection-pool',
      topic: 'Connection pools and performance',
      source: '08-senior/02-performance-pools-virtual-threads.md',
      questions: [
        'What is a connection pool, what does opening a database connection actually cost, what happens when the pool runs out, and why is "make the pool bigger" usually the wrong fix?',
        'Under load, GET /notes starts timing out even though it is a simple query. You find a slow call inside a @Transactional service method and a pool of only 2 connections. Explain the chain of cause and effect, and how you would fix and confirm it.',
        'Explain how HikariCP borrows and returns connections, how the pool interacts with Tomcat\'s worker threads and multiple app instances, and which metrics you would watch before changing anything.',
      ],
      keyPoints: [
        'Opening a connection costs a TCP handshake, a TLS handshake, a login and a server-side process, so HikariCP opens connections once and lends them out; the default maximum is 10',
        'A transaction borrows a connection and returns it when it ends; with none free, requests wait and fail after the connection timeout (30 seconds by default)',
        'More connections are not faster: the database has limited CPU, disk and sessions (PostgreSQL allows 100 by default), and every app instance has its own pool (instances x pool size)',
        'The biggest win is holding connections for less time: no slow calls inside @Transactional, fix N+1 and slow queries, turn off open-in-view',
        'Measure first: hikaricp.connections.pending, active and usage, plus http.server.requests; change one thing and measure again',
      ],
      modelAnswer: {
        whatItIs:
          'A connection pool keeps a few database connections open and lends them to requests, because opening one costs several network round trips, a login and a server process. HikariCP is Spring Boot\'s default, with a maximum of 10.',
        goal:
          'Pay the connection cost once, cap how many sessions hit the database, and find the real bottleneck with metrics instead of guessing.',
        bankingExample:
          'In the Notes app, a Thread.sleep standing in for a slow call inside a @Transactional method, with maximum-pool-size: 2, makes hikaricp.connections.pending climb while seq 500 | xargs -P 50 curl hits GET /notes. Moving the slow work out of the transaction and setting the pool back to 10 brings pending back to 0.0, which confirms the fix.',
      },
    },
    {
      conceptId: 'hard-virtual-threads',
      topic: 'Virtual threads in a Spring Boot app',
      source: '08-senior/02-performance-pools-virtual-threads.md',
      questions: [
        'What are virtual threads, what changes when you set spring.threads.virtual.enabled: true, and why might throughput not improve? Include pinning and ThreadLocal.',
        'A team turns on virtual threads expecting the Notes app to get faster under load, but requests now fail with connection timeouts and a fragile partner API gets overloaded. Explain what happened and what they should do.',
        'Explain how virtual threads mount and unmount on carrier threads, why you never pool them, how to limit access to scarce resources, and the cautions on Java 21.',
      ],
      keyPoints: [
        'Virtual threads are cheap JVM-managed threads; when one blocks it unmounts from its carrier (about one per core), so waiting costs almost nothing',
        'With spring.threads.virtual.enabled: true, Tomcat runs each request on a new virtual thread, and @Async and @Scheduled use them too',
        'They remove the thread limit, not the database limit: the queue moves to HikariCP, and a slow query is still slow; they do not speed up CPU work',
        'Never pool them; limit scarce resources explicitly with a Semaphore or Spring Framework 7\'s @ConcurrencyLimit, because the old 200-thread brake is gone',
        'On Java 21, blocking inside synchronized pins the carrier (fixed in Java 24), so prefer ReentrantLock around blocking calls; don\'t use ThreadLocal as a cache',
      ],
      modelAnswer: {
        whatItIs:
          'Virtual threads are lightweight threads managed by the JVM. A blocked virtual thread unmounts from its carrier thread, so thousands can wait at once while you keep writing simple blocking code.',
        goal:
          'Handle many waiting requests without Tomcat\'s 200-thread limit, while remembering that the connection pool and the database are still the real limits.',
        bankingExample:
          'With spring.threads.virtual.enabled: true, the Notes app logs VirtualThread[#56,tomcat-handler-3]/runnable@ForkJoinPool-1-worker-1 for each request instead of an http-nio-8080-exec thread. Thousands of requests can now wait, but they still share 10 HikariCP connections, so transactions must stay short; calls to a fragile partner get @ConcurrencyLimit(5) or a Semaphore.',
      },
    },
    {
      conceptId: 'hard-db-locking',
      topic: 'Pessimistic and optimistic locking',
      source: '08-senior/03-concurrency-and-consistency.md',
      questions: [
        '100 users like the same note at the same moment, and the note ends up with 18 likes. The app runs as several instances. Why don\'t @Transactional or synchronized stop this, and how do optimistic and pessimistic locking each fix it?',
        'Explain the difference between optimistic and pessimistic locking, how @Version works under the hood, when you would choose each, and how you avoid database deadlocks when one request locks two rows.',
        'You re-run a parallel like race after adding @Version and see 20 responses of 200 and 80 of 409. Explain exactly what happened, why no like was lost, and what you would change for a busy counter.',
      ],
      keyPoints: [
        'Under READ_COMMITTED both transactions can read the old value; each request loads its own entity and there are several app copies, so only the database sees every request',
        'Optimistic: @Version adds "AND version = ?" to every UPDATE; zero rows matched means a conflict, so it throws (ObjectOptimisticLockingFailureException) and rolls back; answer 409 or retry the whole transaction',
        'Pessimistic: @Lock(PESSIMISTIC_WRITE) turns the read into SELECT ... FOR UPDATE, so the second request waits for the lock and then sees the committed value',
        'Optimistic suits rare conflicts (editing a note\'s text); pessimistic suits busy rows (a like counter) but makes requests wait holding threads and connections',
        'Lock two rows in a fixed order (smaller id first) to avoid deadlocks; an atomic UPDATE ... SET likes = likes + 1 also works for counters; prove a fix by re-running the same race',
      ],
      modelAnswer: {
        whatItIs:
          'A lost update happens when two transactions read the same row, both change it in Java, and the second write overwrites the first. Optimistic locking detects that on write with a version column; pessimistic locking prevents it by locking the row on read.',
        goal:
          'Keep shared rows correct under concurrency, across every app instance, and choose the lock by how often conflicts really happen.',
        bankingExample:
          'Against PostgreSQL 18 in Docker, seq 100 | xargs -P 20 curl -X POST /notes/1/like saved only 18 likes with no lock. With @Version it returned 20 x 200 and 80 x 409 and saved exactly 20. With findByIdForUpdate (@Lock(PESSIMISTIC_WRITE)) all 100 returned 200 and the note showed 100 likes.',
      },
    },
    {
      conceptId: 'hard-idempotency',
      topic: 'Idempotency keys for safe retries',
      source: '08-senior/03-concurrency-and-consistency.md',
      questions: [
        'What is an idempotency key, and how do you implement it so that even two identical like requests arriving at the same instant cannot count twice?',
        'A user taps "like", the network drops before the response arrives, and the mobile app retries. Design the server side so the like counts exactly once, including the case where the original and the retry overlap.',
        'Explain why "look up the key, and if it isn\'t there, do the work" is not enough for idempotency, and what makes the Notes app\'s Idempotency-Key design safe.',
      ],
      keyPoints: [
        'The client creates a unique key per intended action, sends it in an Idempotency-Key header, and repeats the same key on retries',
        'In the same transaction as the change: if the key is already stored, return the current result and change nothing',
        'Otherwise claim the key right away with saveAndFlush, before changing anything; the key is the primary key, so the database keeps it unique',
        'For overlapping duplicates, the second INSERT waits on the unique key, then fails with DataIntegrityViolationException once the first commits, so it rolls back (answer 409); the lookup alone is a check-then-act race',
        'Locks cannot spot a retry, because both requests are valid on their own; retries from gateways and message consumers need the same idea',
      ],
      modelAnswer: {
        whatItIs:
          'An idempotent operation has the same effect whether it runs once or several times. An idempotency key lets the server recognise a retried request and skip the work the second time.',
        goal:
          'Clients and networks retry; a retried request must never repeat its effect, even when the original and the retry arrive together.',
        bankingExample:
          'POST /notes/1/like carries Idempotency-Key. NoteService.like checks likeRequestRepository.existsById(key); if absent it saves a LikeRequest with saveAndFlush, then locks the note with findByIdForUpdate and adds the like. 100 requests with keys like-1 to like-100 gave 100 likes, a late retry of like-7 changed nothing, and simultaneous copies of one key counted once.',
      },
    },
    {
      conceptId: 'hard-architecture',
      topic: 'Monolith, modular monolith, microservices',
      source: '08-senior/04-monolith-modular-microservices.md',
      questions: [
        'Compare a monolith, a modular monolith and microservices. What are the real costs of microservices, and how would you choose service boundaries for the Notes app?',
        'Management wants to split the Notes app into microservices "because big companies do". Make the case for or against, explain what a modular monolith offers, and say which part you would split first and which data must stay together.',
        'Explain what changes when a method call becomes a network call and when each service gets its own database, and why a note and its likes must stay in the same service.',
      ],
      keyPoints: [
        'Monolith: one deployment, method calls, one database transaction, simple operations; most of its pain comes from missing internal borders',
        'Modular monolith: one deployment with enforced modules that own their tables, expose a small public API, hide an internal package, talk through events, and are checked automatically (Spring Modulith)',
        'Microservices: independent deployment, scaling and crashes, but network latency, partial failure, versioning, harder debugging and heavy operations (gateway, tracing, containers, pipelines)',
        'Database per service means no @Transactional across services; use eventual consistency and sagas instead of two-phase commit',
        'Draw borders by business capability, keep data that must change together in one service, never share a database; start modular and split only when a team, scaling or reliability need is real',
      ],
      modelAnswer: {
        whatItIs:
          'A monolith is one deployable app with free calls between classes; a modular monolith is one deployable app with enforced internal modules; microservices are separately deployed apps with their own databases, talking over the network.',
        goal:
          'Pick the least complex structure that solves the team\'s real pressures, and keep the option to split later along clean borders.',
        bankingExample:
          'The Notes app runs as a modular monolith with note and notification modules; notification only listens to NoteCreatedEvent and imports nothing from note.internal, so it is the easiest to split into notification-service. A note and its likes stay in note-service, so the row lock from 8.3 still works in one transaction.',
      },
    },
    {
      conceptId: 'hard-sagas',
      topic: 'Consistency across services: eventual consistency and sagas',
      source: '08-senior/04-monolith-modular-microservices.md',
      questions: [
        'Once each microservice has its own database, how do you keep data consistent across services? Explain why @Transactional and two-phase commit don\'t fit, and how sagas with compensating actions work.',
        'Sharing a note now spans note-service, which marks it shared, and notification-service, which sends the invite. Design how this stays correct when the invite step fails, and compare choreography with orchestration.',
        'Explain eventual consistency, sagas, compensating actions, and the design rule that keeps the Notes app\'s like counter out of this complexity.',
      ],
      keyPoints: [
        'Each service owns its database, so no single database transaction can cover two services; a @Transactional method stops at the service border',
        'Two-phase commit is rarely used between microservices: it is slow, and a coordinator failure at the wrong moment can leave databases waiting',
        'Eventual consistency: services may disagree briefly and converge once all messages are processed',
        'A saga is a chain of local transactions linked by events, with a compensating action (an undo step) for each step if a later one fails; choreography has no boss, orchestration has a coordinator that tracks state',
        'Keep data that must change together inside one service; a note and its likes stay in note-service, so a like stays one normal database transaction',
      ],
      modelAnswer: {
        whatItIs:
          'When one business action spans services with separate databases, there is no shared transaction. A saga runs each step as a local transaction, linked by events, and undoes earlier steps with compensating actions when a later one fails.',
        goal:
          'Keep multi-service actions correct without distributed transactions, and avoid needing them by keeping data that changes together in one service.',
        bankingExample:
          'In a choreographed flow, note-service marks the note shared and publishes an event, and notification-service sends the invite. If the invite fails for good, notification-service publishes a failure event and note-service runs the compensating action, marking the note not shared again. Likes never become a saga, because a note and its likes live in note-service together.',
      },
    },
    {
      conceptId: 'hard-resilience',
      topic: 'Circuit breakers, timeouts and retries',
      source: '08-senior/05-spring-cloud.md',
      questions: [
        'Explain how one slow or broken service can drag down another, and how timeouts, retries, circuit breakers and fallbacks prevent it. Describe the three circuit breaker states.',
        'notification-service is down, and every note save in note-service now takes about a second because of retries. Explain what is happening and how a circuit breaker changes it, including what a safe fallback looks like.',
        'Why can a fallback on both @Retry and @CircuitBreaker stop retries from happening, how do timeouts and ignored exceptions fit in, and what does a circuit breaker do in its CLOSED, OPEN and HALF_OPEN states?',
      ],
      keyPoints: [
        'A cascading failure: callers wait on a slow or failing service until they become slow or fail too',
        'Every remote call needs connect and read timeouts (spring.http.clients.*); a breaker only helps if slow calls actually end',
        'CLOSED lets calls through and counts results in a sliding window; OPEN fails fast and runs the fallback; HALF_OPEN lets a few trial calls through to test recovery',
        'Put the fallback on the outer @Retry; a fallback on the inner @CircuitBreaker answers first, so the retry never sees a failure; ignore CallNotPermittedException in the retry so an open breaker is not retried',
        'Retry only calls that are safe to repeat (reads, or writes with an idempotency key); fallbacks must be honest, such as logging a skipped notification, never faking success',
      ],
      modelAnswer: {
        whatItIs:
          'Resilience patterns protect a caller from a sick dependency: timeouts end slow calls, retries ride out short blips, and a circuit breaker stops calling a service that keeps failing and answers with a fallback instead.',
        goal:
          'One broken app should not make the others slow or broken; failing fast frees threads and gives the sick app time to recover.',
        bankingExample:
          'NotificationClient.noteCreated has @Retry(name = "notifications", fallbackMethod = "skipNotification") and @CircuitBreaker(name = "notifications"). With notification-service stopped, the first note took about 1.1 s (3 attempts), the second about 0.5 s, then the breaker opened after 4 of 4 failures and saves took about 10 ms; /actuator/circuitbreakers showed "state":"OPEN".',
      },
    },
    {
      conceptId: 'hard-cloud-infrastructure',
      topic: 'API gateway, configuration and service discovery',
      source: '08-senior/05-spring-cloud.md',
      questions: [
        'What problems do an API gateway, Config Server and service discovery solve once a system is split into services? Explain how each works and what Kubernetes can replace.',
        'After the split, the mobile app talks to two hosts, note-service hard-codes http://localhost:8082 for notification-service, and the addresses differ in Docker. Explain how a gateway route and environment-based configuration fix this, and what the gateway must not do.',
        'Walk a request to GET /api/notes/1 through a Spring Cloud Gateway route: predicate, filters and destination. Then explain how Eureka registration and Config Server change things in larger systems.',
      ],
      keyPoints: [
        'An API gateway is one front door: a route has predicates (Path=/api/notes/**), filters (StripPrefix=1) and a destination uri; it also applies cross-cutting rules like token checks, rate limits, request ids and CORS',
        'The gateway must not hold business rules such as unique titles; those stay in the service that owns the data',
        'Addresses come from configuration with local defaults, such as ${NOTE_SERVICE_URL:http://localhost:8081}; Spring Cloud versions come from the spring-cloud-dependencies BOM, the release train',
        'Config Server keeps every app\'s settings in one Git repository, loaded with spring.config.import; discovery (Eureka) lets instances register by name and send heartbeats, and callers pick a live instance',
        'On Kubernetes, Services and DNS replace Eureka, and ConfigMaps and Secrets replace Config Server; retries and circuit breakers still live in code',
      ],
      modelAnswer: {
        whatItIs:
          'Spring Cloud packages the infrastructure a split system needs: a gateway as the single front door, central configuration, and discovery so apps find each other by name.',
        goal:
          'Clients know one address, no address or setting is hard-coded into an app, and every request gets the same cross-cutting checks in one place.',
        bankingExample:
          'api-gateway uses spring-cloud-starter-gateway-server-webmvc with one route: Path=/api/notes/** and StripPrefix=1 to ${NOTE_SERVICE_URL:http://localhost:8081}, so GET localhost:8080/api/notes/1 reaches note-service as GET /notes/1. note-service reads NOTIFICATION_SERVICE_URL the same way, and Docker Compose sets both variables. The unique-title rule stays in NoteService.',
      },
    },
    {
      conceptId: 'hard-outbox',
      topic: 'The dual-write problem and the transactional outbox',
      source: '08-senior/06-messaging-event-driven.md',
      questions: [
        'What is the dual-write problem, and how does the transactional outbox pattern solve it? How does this compare with sending to Kafka from a @TransactionalEventListener after the commit?',
        'note-service saves a note and then sends NoteCreatedEvent to Kafka from an after-commit listener. Sometimes followers are never notified. Explain why, what would go wrong if you sent before the commit instead, and design a reliable fix.',
        'Explain why you cannot commit to PostgreSQL and Kafka together, walk through the outbox pattern step by step, and explain why duplicates are acceptable but lost events are not.',
      ],
      keyPoints: [
        'The database and the broker are two systems that cannot be committed together, so one write can succeed while the other fails',
        'Commit then send can lose the event (note saved, nobody told); send then commit can announce a note that rolled back',
        'Outbox: save an OutboxEvent row in the same database transaction as the note, then a separate @Scheduled job sends unsent rows to Kafka, waits for the broker to confirm, and marks them sent',
        'If the job crashes after sending, it sends again later; that duplicate is fine because consumers are idempotent',
        'An after-commit @TransactionalEventListener only runs after a successful commit, but the event lives in memory, so a crash or a Kafka outage right after the commit loses it; the outbox row survives',
      ],
      modelAnswer: {
        whatItIs:
          'The transactional outbox saves each event as a row in the same database transaction as the business change. A separate publisher sends those rows to the broker later and marks them sent.',
        goal:
          'The change and its event are committed together or not at all; a broker outage only delays events and never loses them.',
        bankingExample:
          'NoteService.createNote saves the Note and outboxEventRepository.save(OutboxEvent.of("note-created", saved.getId().toString(), new NoteCreatedEvent(...))) in one transaction. A scheduled job sends unsent rows to the note-created topic, keyed by note id, and marks them sent. The simpler NoteEventPublisher, which calls kafkaTemplate.send after the commit, can lose an event if Kafka is down at that moment.',
      },
    },
    {
      conceptId: 'hard-kafka',
      topic: 'Kafka: partitions, consumer groups and delivery',
      source: '08-senior/06-messaging-event-driven.md',
      questions: [
        'Explain Kafka topics, partitions, keys, offsets and consumer groups. How does Kafka keep order, why must consumers be idempotent, and what do you do with a message that always fails?',
        'notification-service sometimes tells followers about the same note twice, and one malformed message stopped all notifications for an hour. Explain why both happen in Kafka and how you would fix them.',
        'How would you choose the message key for NoteCreatedEvent, how many notification-service instances can usefully share the note-created topic, what delivery guarantee does Kafka usually give, and when would you pick RabbitMQ instead?',
      ],
      keyPoints: [
        'A topic is split into partitions, each an ordered append-only log; a message\'s position is its offset; the key picks the partition, so the same key always lands in the same partition',
        'Order holds only within a partition, so key by what must stay ordered (the note id); a consumer group shares partitions, one instance per partition, extra instances sit idle, and every group sees every message',
        'The consumer commits its offset after processing; a crash before the commit means the message is read again: at-least-once delivery',
        'Idempotent consumers remember what they handled under a unique key (a NotifiedNote row per note id), checked and written in the same transaction',
        'A poison message retried forever blocks its partition; after a few retries the DefaultErrorHandler with a DeadLetterPublishingRecoverer moves it to a dead-letter topic; RabbitMQ suits task queues with flexible routing',
      ],
      modelAnswer: {
        whatItIs:
          'Kafka stores messages in topics split into ordered partitions and keeps them after they are read. Consumer groups share the partitions, and each reader tracks its position with offsets.',
        goal:
          'Decouple apps in time: the producer never waits for readers, readers catch up after an outage, and each key\'s messages stay in order.',
        bankingExample:
          'NoteEventPublisher sends NoteCreatedEvent to the 3-partition note-created topic keyed by note id. NoteCreatedListener in the notification-service consumer group skips any note id already in NotifiedNote, so a redelivery is harmless. With notification-service stopped, three new notes waited in Kafka and arrived when it restarted, and kafka-consumer-groups.sh --describe showed the offsets and lag per partition.',
      },
    },
    {
      conceptId: 'hard-observability',
      topic: 'Observability: metrics, traces and logs',
      source: '08-senior/07-observability.md',
      questions: [
        'What are the three pillars of observability, how does distributed tracing follow one request across services and Kafka, and what should you alert on?',
        'A user says saving a note at 10:15 took ten seconds and the notification came twenty minutes later. The request crossed api-gateway, note-service, Kafka and notification-service. Explain how you would find the cause with metrics, traces and logs.',
        'Explain spans, trace ids, context propagation, sampling, the Micrometer Observation API, and why percentiles and low-cardinality tags matter.',
      ],
      keyPoints: [
        'Logs record events, metrics are numbers over time (detect problems), traces show one request\'s path as timed spans (find where); together they explain what happened',
        'Each app creates spans sharing one trace id and passes it on in the traceparent header over HTTP or in a Kafka header (with observation-enabled on the template and the listener); the trace id sits in the MDC, so Boot prints [traceId-spanId] on every log line',
        'Use percentiles (p95) not averages, the RED checklist (rate, errors, duration), and alert on symptoms users feel',
        'Keep metric tags low-cardinality (no note ids); put ids in logs and spans; sampling.probability controls cost (1.0 while learning, often 0.1 in production); threads you start yourself lose the context',
        'The Observation API instruments a step once and produces both a timer metric and a span',
      ],
      modelAnswer: {
        whatItIs:
          'Observability is answering new questions about a running system from its outputs: logs, metrics and traces, tied together by a trace id that travels with each request.',
        goal:
          'Detect problems with metrics, find where they happen with traces, and see exactly what happened with the logs of that one request.',
        bankingExample:
          'The note-service log line for the slow save carries trace id 4bf92f35...; in Grafana\'s Tempo view, 9.4 s of the 9.8 s sat in the notes.format observation, and the Kafka receive span in notification-service started 20 minutes late because its consumer group had a large lag. A p95 alert on POST /notes would have fired before the user complained.',
      },
    },
    {
      conceptId: 'hard-kubernetes',
      topic: 'Containers, Kubernetes and 12-factor apps',
      source: '08-senior/08-docker-kubernetes-12-factor.md',
      questions: [
        'Explain readiness versus liveness probes, what happens during a Kubernetes rolling update, how Spring Boot\'s graceful shutdown keeps it safe, and which twelve-factor rules matter most for notes-system.',
        'During a one-minute PostgreSQL outage, every note-service pod restarted in a loop, and every release cuts off a few requests mid-flight. Explain both problems and the Spring Boot and Kubernetes settings that fix them.',
        'Explain the difference between an image and a container, the main Kubernetes objects, and what scaling note-service from 3 to 6 pods does to database connections and scheduled jobs.',
      ],
      keyPoints: [
        'An image is a read-only layered package built once; a container is a running copy; Deployments keep N pods running, Services give a stable name, ConfigMaps and Secrets provide config as environment variables',
        'Readiness decides whether a pod gets traffic; liveness decides whether it is restarted; never put the database in liveness, add db to the readiness group instead',
        'Rolling update: start a new pod, wait for readiness, then send SIGTERM to an old pod; old and new versions run together, so schema changes add first and remove later',
        'Spring Boot shuts down gracefully by default: on SIGTERM it stops taking new requests and lets in-flight ones finish',
        'Twelve-factor: config in the environment, stateless processes, logs to stdout, disposability; scaling multiplies connections (pods x pool) and @Scheduled jobs (use a lock such as ShedLock)',
      ],
      modelAnswer: {
        whatItIs:
          'Docker packages an app as an image; Kubernetes runs images as pods, keeps the desired number running, routes traffic only to ready pods, and replaces pods during rolling updates.',
        goal:
          'Release and heal without dropping requests: honest health probes, graceful shutdown, and stateless apps configured from the environment.',
        bankingExample:
          'note-service sets management.endpoint.health.group.readiness.include: readinessState, db, so stopping PostgreSQL makes /actuator/health/readiness answer 503 while liveness stays UP and no pod restarts. Graceful shutdown lets an in-flight POST /notes finish after SIGTERM. Going from 3 to 6 replicas means 60 database connections, and ShedLock keeps the outbox publisher running in one pod at a time.',
      },
    },
    {
      conceptId: 'hard-twelve-factor-config',
      topic: 'One image everywhere: containers, Compose and configuration',
      source: '08-senior/08-docker-kubernetes-12-factor.md',
      questions: [
        'How do you run one note-service image on a laptop, in Docker Compose and on Kubernetes without rebuilding it? Explain where its settings and secrets come from in each place.',
        'note-service works from your IDE but fails inside Docker Compose with "Connection refused" to localhost:5432 and to Kafka. Explain why, and what you change in Compose and in Kafka\'s settings.',
        'Explain the twelve-factor rules for config, backing services, logs and disposability, and how Spring Boot\'s relaxed binding, Docker Compose, ConfigMaps and Secrets support them.',
      ],
      keyPoints: [
        'Build the image once and pass every environment-specific setting as an environment variable; relaxed binding maps SPRING_DATASOURCE_URL onto spring.datasource.url',
        'Inside a container, localhost means that container itself; containers in Compose reach each other by service name (postgres, kafka), and pods on Kubernetes by Service name',
        'Kafka hands clients its advertised listener address, so inside Compose it must advertise kafka:9092, not localhost:9092',
        'Settings go in ConfigMaps and passwords in Secrets, both injected as environment variables with envFrom; never bake config or secrets into the image or Git',
        'Twelve-factor: config in the environment, backing services as attached resources swapped by URL, logs to stdout, processes that start fast, stop gracefully and keep no state',
      ],
      modelAnswer: {
        whatItIs:
          'A twelve-factor app keeps everything that differs between environments in the environment, so one image runs unchanged on a laptop, in Docker Compose and on Kubernetes.',
        goal:
          'Build once, configure per place, swap backing services by URL, and never ship passwords inside an image or a Git repository.',
        bankingExample:
          'docker-compose.yml gives note-service SPRING_DATASOURCE_URL=jdbc:postgresql://postgres:5432/notes, SPRING_KAFKA_BOOTSTRAP_SERVERS=kafka:9092 and OTLP endpoints at observability:4318, and gives api-gateway NOTE_SERVICE_URL=http://note-service:8081. On Kubernetes, the same image gets SPRING_DATASOURCE_URL from the note-service-config ConfigMap and the username and password from note-service-secret.',
      },
    },

    // ---------------- Deep topics from part 9 ----------------
    {
      conceptId: 'hard-integration-tests',
      topic: 'Integration tests and the Spring context cache',
      source: '09-testing/13-integration-tests-springboottest.md',
      questions: [
        'Why do integration tests usually avoid @Transactional for cleanup, what is the difference between MOCK and RANDOM_PORT, and how do you keep a large Spring test suite fast?',
        'The team\'s Spring test suite takes 25 minutes, and a @Transactional integration test of the transfer passes even though after-commit behavior is broken in production. Explain both problems and how you would fix them.',
        'Explain what a full @SpringBootTest proves that slices cannot, how the context cache key works, and how a good transfer integration test arranges, acts, asserts and cleans up.',
      ],
      keyPoints: [
        '@SpringBootTest starts the whole app; with @AutoConfigureMockMvc and Testcontainers, a test can go from HTTP through security, validation, the service and PostgreSQL',
        'With MOCK, MockMvc runs on the test thread, so a test-level @Transactional is joined by the service and rolled back: the transfer never commits and after-commit logic never runs',
        'With RANDOM_PORT a real server handles the request on its own thread and commits, so a test @Transactional cannot roll it back',
        'Clean up explicitly in @BeforeEach in foreign-key order (history, accounts, customers), and reload data after the Act step to see what is committed',
        'Contexts are cached by key: configuration and @Import, profiles, properties, the set of @MockitoBean fields and webEnvironment; share one setup, avoid @DirtiesContext, and keep integration tests few',
      ],
      modelAnswer: {
        whatItIs:
          'An integration test runs the whole application with a real database to check that the layers cooperate. Spring caches each test context by its configuration, and test-level transactions behave differently depending on whether a real server runs.',
        goal:
          'Prove real commits and the joins between layers for the few paths where cooperation is the risk, while keeping the suite fast by sharing one cached context.',
        bankingExample:
          'TransferIntegrationTest deletes transactions, accounts and customers in @BeforeEach, posts the transfer through MockMvc with a jwt() user, then reloads both balances and the TRANSFER_OUT and TRANSFER_IN rows. All integration tests import the same TestcontainersConfig and only mock JwtDecoder, so they share one context instead of starting dozens.',
      },
    },
    {
      conceptId: 'hard-when-not-to-mock',
      topic: 'Captors, spies and when not to mock',
      source: '09-testing/10-mockito-deeper.md',
      questions: [
        'What should you not mock, and why? Explain over-verification, "don\'t mock types you don\'t own", and how ArgumentCaptor and spies fit in.',
        'A test for AccountService.deposit mocks the Account entity and verifies that account.deposit(50.00) was called. A reviewer says the test is worthless. Explain why, and rewrite the approach so it actually protects the bank.',
        'Explain how an ArgumentCaptor checks what was saved, why a spy should be stubbed with doReturn, and the rules that keep mock-based tests honest and refactoring-friendly.',
      ],
      keyPoints: [
        'Don\'t mock values and simple objects (Account, TransferRequest, BankProperties, Clock); a mocked Account returns whatever you stub, so it cannot test balances',
        'Mock only at boundaries (database, other services, email); don\'t mock library types you don\'t own, wrap them and test the wrapper for real',
        'Don\'t over-verify: verifying every call copies the implementation and breaks on harmless refactors; verify writes and must-not-happen calls, stub reads',
        'ArgumentCaptor (capture() inside verify, then getValue or getAllValues) checks what was passed, for example every field of a saved Transaction',
        'A spy runs real methods; stub it with doReturn because when() calls the real method; needing a partial mock or many mocks is a design smell',
      ],
      modelAnswer: {
        whatItIs:
          'Mocks are for the slow, external edges of the system; everything else should be real. Captors let a test check what was passed to a dependency, and spies wrap real objects, but over-mocking and over-verifying turn tests into copies of the code.',
        goal:
          'Tests that check real behavior and outcomes, catch real bugs, and survive refactoring that keeps behavior the same.',
        bankingExample:
          'The mocked-Account test never checks that 100.00 plus 50.00 is 150.00 and even fails on getOwner() returning null. The honest version uses a real Account, mocks only the two repositories, asserts the 150.00 balance, and captures the saved Transaction to check DEPOSIT, 50.00, balanceAfter 150.00 and createdAt from the fixed Clock.',
      },
    },
    {
      conceptId: 'hard-tdd-coverage',
      topic: 'Good tests, TDD and coverage',
      source: '09-testing/16-what-makes-a-good-test.md',
      questions: [
        'What makes a good test? Explain FIRST, red-green-refactor, why 100% coverage is not a goal, and what mutation testing adds.',
        'A manager sets a 100% line coverage target for the bank and the team hits it in a week. Explain why that number may mean little, what you would measure instead, and how TDD and mutation testing give real confidence.',
        'Walk through a TDD cycle that fixes Account.deposit accepting negative amounts, explain what happens when you notice a second bug during the refactor step, and how branch coverage differs from line coverage.',
      ],
      keyPoints: [
        'FIRST: fast, independent, repeatable, self-validating, timely; plus one behavior per test, clear names, testing behavior not implementation, no logic, clear failure messages',
        'TDD: red (write one failing test and watch it fail), green (simplest code that passes), refactor (improve with tests green); refactoring must not change behavior, so a newly noticed bug starts a new red test',
        'Coverage measures what ran, not what was checked; a test with no assertions gives full coverage; branch coverage is stricter than line coverage',
        'Use coverage as a map of untested code, not a target; targets produce fragile, over-mocked tests',
        'Mutation testing (PIT) changes code (for example < into <=) and checks that a test fails; boundary tests kill such mutants; fix flaky tests quickly (fixed Clock, fresh data, no Thread.sleep)',
      ],
      modelAnswer: {
        whatItIs:
          'Good tests are fast, independent, repeatable, self-validating and timely, and check one behavior through public methods. TDD writes a failing test first, then the simplest passing code, then refactors. Coverage shows which code ran; mutation testing shows whether the tests would notice a change.',
        goal:
          'A suite the team trusts, runs often and does not have to fix after every refactor, with coverage used to find gaps rather than to chase a number.',
        bankingExample:
          'Red: negativeDepositIsRefusedAndTheBalanceIsUnchanged fails because the balance drops to 50.00. Green: add a signum() check in Account.deposit. During the refactor a negative withdraw is spotted acting as a hidden deposit, so it gets its own red test first, then both checks move into requireNotNegative. A withdrawRuns test with no assertion covers every line yet would pass if withdraw added money; PIT turning < into <= is caught by withdrawingExactlyTheBalanceIsAllowed.',
      },
    },
  ],
};
