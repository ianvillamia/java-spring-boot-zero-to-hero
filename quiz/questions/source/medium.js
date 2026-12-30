// Source for questions/medium.json. Edit here, then run: npm run questions
// Each concept has three phrasings (v1, v2, v3) that test the same idea.
export default {
  level: 'medium',
  title: 'Medium',
  parts: ['05-data', '06-mid-level', '07-java-concurrency', '09-testing'],
  concepts: [
    // ---------------- Part 5: data ----------------
    {
      conceptId: 'med-jpa-hibernate-spring-data',
      topic: 'JPA, Hibernate and Spring Data JPA',
      source: '05-data/02-jpa-hibernate-entities-relationships.md',
      questions: [
        'What is the difference between JPA, Hibernate and Spring Data JPA? And how does an AccountRepository interface with no class behind it actually work?',
        'You write "interface AccountRepository extends JpaRepository<Account, Long>" with a method findByAccountNumber, and never write a class. Explain who does the real work at each layer, from your interface down to the SQL.',
        'Explain how the three layers JPA, Hibernate and Spring Data JPA fit together, and what happens at startup when Spring finds a repository interface with derived query methods.',
      ],
      keyPoints: [
        'JPA (Jakarta Persistence) is a specification: rules and annotations like @Entity and @Id, mostly interfaces, no working code',
        'Hibernate is an implementation of JPA: it writes and runs the SQL and builds objects from the rows',
        'Spring Data JPA sits on top and creates repository implementations from interfaces at startup (a proxy backed by SimpleJpaRepository)',
        'Derived queries: Spring Data reads method names like findByAccountNumber and turns them into queries; a name that matches no field fails at startup',
        'An entity needs @Entity, an @Id, and a no-argument constructor; @Query with JPQL is used when a name gets too long',
      ],
      modelAnswer: {
        whatItIs:
          'JPA is the standard: annotations and interfaces that describe how a class maps to a table. Hibernate is the library that implements it and does the real work of generating SQL and building objects. Spring Data JPA sits on top and writes your repository classes for you from an interface.',
        goal:
          'Code against one standard, let a mature library handle the SQL, and avoid writing repetitive data-access classes. Mistakes in derived query names show up at startup, not in front of a customer.',
        bankingExample:
          'Account uses jakarta.persistence annotations (JPA). AccountRepository is only an interface; at startup Spring Data creates a proxy for it, sends save and findById to SimpleJpaRepository, and turns findByAccountNumber into "where accountNumber = ?". Hibernate then runs the SELECT against the accounts table.',
      },
    },
    {
      conceptId: 'med-dirty-checking',
      topic: 'Persistence context and dirty checking',
      source: '05-data/02-jpa-hibernate-entities-relationships.md',
      questions: [
        'In AccountService.deposit we load the account, call account.deposit(amount), and never call save(account), yet the new balance is stored. Explain why.',
        'Explain the persistence context, the four entity states, and dirty checking. When do you need save() and when don\'t you?',
        'What goes wrong if you change an Account object after its transaction has ended and expect the change to be saved? Explain managed vs detached entities and how Hibernate finds changes.',
      ],
      keyPoints: [
        'The persistence context is a short-lived memory area that holds every entity loaded or saved during the current transaction (also a first-level cache)',
        'Entity states: new (transient), managed, detached, removed',
        'Hibernate keeps a snapshot of each managed entity; before commit it flushes, compares current values with the snapshot, and writes an UPDATE for changed fields',
        'So a changed managed entity needs no save(); save() is needed for new objects so Hibernate learns they exist',
        'Changes to a detached entity (after the transaction ended) are ignored, because nothing is watching it',
      ],
      modelAnswer: {
        whatItIs:
          'Inside a transaction, every loaded entity is managed by the persistence context. Hibernate keeps a snapshot of its original values, and at flush time, just before commit, it compares each managed entity with its snapshot and writes an UPDATE for whatever changed. This is dirty checking.',
        goal:
          'Let you work with plain objects and not remember to save every change, while understanding that it only works for managed entities inside a transaction.',
        bankingExample:
          'AccountService.deposit is @Transactional: findById loads account 1 (managed, snapshot balance 100.00), account.deposit(50.00) changes it to 150.00, and at commit Hibernate writes "update accounts set balance = 150.00". The new Transaction history row still needs transactionRepository.save(...) because it is a new object.',
      },
    },
    {
      conceptId: 'med-transactional-basics',
      topic: '@Transactional and rollback rules',
      source: '05-data/03-transactions.md',
      questions: [
        'What does @Transactional do behind the scenes, and when does Spring roll back versus commit?',
        'A transfer withdraws 100.00 from one account and then the deposit to the other account fails. Explain how @Transactional protects the bank, and describe two ways a developer can accidentally get a half-done transfer committed anyway.',
        'Explain database transactions and ACID in plain words, then explain Spring\'s default rollback rules, including what happens with checked exceptions and with exceptions you catch inside the method.',
      ],
      keyPoints: [
        'A transaction makes a group of database changes all-or-nothing: commit saves them, rollback undoes them (ACID: atomicity, consistency, isolation, durability)',
        'Spring wraps the bean in a proxy; the proxy asks the transaction manager to begin, calls the method, then commits on normal return or rolls back on an exception',
        'The connection and persistence context are tied to the current thread, so every repository call in the method joins the same transaction',
        'By default it rolls back on RuntimeException and Error, but commits on checked exceptions (use rollbackFor or unchecked business exceptions)',
        'An exception caught inside the method is never seen by the proxy, so it commits half the work; put @Transactional on public service methods and keep transactions short',
      ],
      modelAnswer: {
        whatItIs:
          'A database transaction groups changes so they all succeed or all fail. @Transactional makes Spring wrap the bean in a proxy that starts a transaction before the method, then commits if it returns normally or rolls back if a RuntimeException or Error leaves it.',
        goal:
          'Make a business action all-or-nothing without writing begin/commit/rollback code, while knowing the traps: checked exceptions commit by default, and a caught exception never triggers a rollback.',
        bankingExample:
          'TransferService.transfer withdraws, deposits and saves two history rows inside one transaction. InsufficientFundsException extends RuntimeException, so a failure rolls everything back. If the code caught the exception and only logged it, or threw a checked exception without rollbackFor, the withdrawal could be committed without the matching deposit.',
      },
    },
    {
      conceptId: 'med-n-plus-one',
      topic: 'N+1, lazy and eager loading',
      source: '05-data/04-n-plus-one-lazy-eager.md',
      questions: [
        'What is the N+1 problem, how do you spot it, and how do you fix it?',
        'An admin page lists all customers with their accounts. It is fast with 10 customers and takes many seconds with 50,000. Explain what is probably happening and how you would fix it.',
        'Explain lazy vs eager loading in JPA, why LazyInitializationException happens, and why switching relationships to EAGER is the wrong fix.',
      ],
      keyPoints: [
        'Lazy loads related data only when first touched (through a proxy or lazy collection); eager loads it right away; @ManyToOne and @OneToOne are eager by default, so set them LAZY',
        'N+1: one query loads N parents, then lazy loading runs one more query per parent; the SQL is fine, the number of queries is the problem',
        'Spot it by logging org.hibernate.SQL and counting queries, with realistic data sizes',
        'Fixes: JOIN FETCH, @EntityGraph, default_batch_fetch_size, or a DTO projection that selects only needed columns',
        'LazyInitializationException means lazy data was touched after the persistence context closed; fix by mapping to DTOs inside the transaction, not by going EAGER (and turn off open-in-view)',
      ],
      modelAnswer: {
        whatItIs:
          'With lazy loading, related data is fetched only when the code touches it. In a loop, that turns into one query for the list and one extra query per item: N+1 queries. LazyInitializationException is the related error when lazy data is touched after the persistence context has closed.',
        goal:
          'Load exactly what a screen needs in one or a few queries, decided per query, so database time does not grow with every row and lazy loading never happens by surprise in the web layer.',
        bankingExample:
          'Looping over customerRepository.findAll() and calling customer.getAccounts() runs 1 + N queries. "select c from Customer c left join fetch c.accounts", an @EntityGraph(attributePaths = "accounts"), or a CustomerAccountSummary projection brings it down to one query. The bank also sets spring.jpa.open-in-view: false so all loading stays in the service.',
      },
    },
    {
      conceptId: 'med-flyway',
      topic: 'Flyway migrations',
      source: '05-data/05-flyway-migrations.md',
      questions: [
        'Why use Flyway instead of ddl-auto: update, and how does Flyway decide which migrations to run?',
        'A developer edits V2__create_accounts.sql after it already ran on the test server, and now the app refuses to start there. Explain why, and what they should have done.',
        'Explain how Flyway works at startup: file naming, the schema history table, checksums, and the golden rule about applied migrations.',
      ],
      keyPoints: [
        'A migration is a versioned SQL script that changes the schema; files live in db/migration and are named V<version>__<description>.sql (two underscores)',
        'ddl-auto: update guesses changes, cannot rename safely, has no history, and gives different schemas on different databases',
        'Flyway records each applied migration in flyway_schema_history with a checksum, and runs only pending ones in version order, before JPA starts',
        'Editing an applied migration changes its checksum, so validation fails and the app will not start; fix mistakes with a new migration (roll forward)',
        'Keep ddl-auto: validate so Hibernate only checks the schema; migrations can add rules Hibernate never would, like CHECK (balance >= 0)',
      ],
      modelAnswer: {
        whatItIs:
          'Flyway runs versioned SQL scripts in order, exactly once per database, at startup and before Hibernate. It stores each applied version and a checksum of its file in flyway_schema_history, and runs only the files that are newer than the last applied one.',
        goal:
          'Controlled, reviewed, repeatable schema changes with a full history, identical on every database. Applied migrations are frozen: a fix is always a new migration.',
        bankingExample:
          'V1 to V3 create customers, accounts (with CHECK (balance >= 0)) and transactions; a later V4 adds an index on transactions. Editing V2 to widen account_number breaks every database that already ran it with a checksum mismatch; the right fix is V5__widen_account_number.sql.',
      },
    },

    // ---------------- Part 6: mid-level ----------------
    {
      conceptId: 'med-aop-proxies',
      topic: 'AOP and proxies',
      source: '06-mid-level/01-aop-and-proxies.md',
      questions: [
        'What is AOP, and how does Spring implement it with proxies? Explain when the proxy is created and what happens on a call.',
        'Writing audit, timing and transaction code inside every service method gets messy. Explain how Spring AOP solves this, including aspect, advice, pointcut and join point.',
        'Explain the difference between a JDK dynamic proxy and a CGLIB proxy, which one Spring Boot uses by default, and what limits come with it.',
      ],
      keyPoints: [
        'AOP adds cross-cutting behavior (transactions, audit, security, caching) around many methods, written once in an aspect',
        'Aspect = class holding the concern; advice = the code that runs (@Before, @After, @Around...); pointcut = rule picking methods; join point = a method call on a bean',
        'At startup a BeanPostProcessor (the auto-proxy creator) checks each finished bean and, if advice applies, returns a proxy wrapping the real target; other beans get the proxy',
        'Advice runs only when a call passes through the proxy',
        'JDK proxies implement the bean\'s interfaces; CGLIB creates a subclass (Spring Boot\'s default), so final and private methods cannot be advised',
      ],
      modelAnswer: {
        whatItIs:
          'AOP is a way to add shared behavior around methods without writing it inside each one. Spring does it with proxies: after a bean is created, a BeanPostProcessor wraps it in a proxy that runs the advice before and after calling the real object.',
        goal:
          'Keep business code focused on business rules and keep cross-cutting concerns in one place, applied the same way everywhere, while knowing the advice only runs for calls that go through the proxy.',
        bankingExample:
          'AuditAspect has @Around("@annotation(audited)"), so TransferService.transfer, marked @Audited and @Transactional, gets one CGLIB proxy with both advices. TransferController receives the proxy; the transfer method itself contains no audit or transaction code.',
      },
    },
    {
      conceptId: 'med-security-filter-chain',
      topic: 'Spring Security: authentication, authorization, filter chain',
      source: '06-mid-level/02-spring-security-basics.md',
      questions: [
        'What is the difference between authentication and authorization, and how does Spring Security process a request before it reaches a controller?',
        'Customer 1 has a valid token with role CUSTOMER and calls GET /api/accounts/7, which belongs to customer 2. Walk through what Spring Security does, and explain why role checks alone are not enough.',
        'Explain the Spring Security filter chain, how URL rules are matched, and when the client gets a 401 versus a 403.',
      ],
      keyPoints: [
        'Authentication proves who the user is; authorization decides what that user may do',
        'Requests pass Tomcat -> DelegatingFilterProxy -> FilterChainProxy -> a SecurityFilterChain of filters (bearer token filter, ExceptionTranslationFilter, AuthorizationFilter) before the DispatcherServlet',
        'URL rules in requestMatchers are checked top to bottom and the first match wins; hasRole("ADMIN") checks the authority ROLE_ADMIN; anyRequest().authenticated() is the safety net',
        '401 means not authenticated (no or bad token); 403 means authenticated but not allowed',
        'Role is not ownership: @PreAuthorize with @EnableMethodSecurity checks the data, for example that the account belongs to the caller',
      ],
      modelAnswer: {
        whatItIs:
          'Authentication answers "who are you?" and authorization answers "what may you do?". Spring Security is a chain of servlet filters in front of the controllers that reads the token, stores the user in the SecurityContext, and checks the URL rules; method security adds data checks on services.',
        goal:
          'Apply security in one central place for every request so no endpoint is forgotten, using coarse URL rules for roles and @PreAuthorize for rules that depend on the data.',
        bankingExample:
          'The bearer token filter verifies customer 1\'s JWT and the AuthorizationFilter lets it through, because /api/** needs CUSTOMER. AccountService.getAccount has @PreAuthorize("hasRole(\'ADMIN\') or @accountSecurity.isOwner(#accountId, authentication)"); account 7 belongs to customer 2, so the proxy throws AccessDeniedException and the client gets 403. No token at all would be a 401.',
      },
    },
    {
      conceptId: 'med-jwt-csrf',
      topic: 'JWT, stateless APIs and CSRF',
      source: '06-mid-level/02-spring-security-basics.md',
      questions: [
        'What is a JWT, how is it protected, and what are its risks? And why can a stateless bearer-token API safely disable CSRF?',
        'The bank API is called by a mobile app with "Authorization: Bearer <token>" and SecurityConfig disables CSRF. Explain what is inside the token, how the API trusts it, and why disabling CSRF is fine here but not on a cookie-based site.',
        'Explain the three parts of a JWT, what Base64URL encoding means for privacy, why tokens should be short-lived, and how a CSRF attack works.',
      ],
      keyPoints: [
        'A JWT has three Base64URL parts: header, payload (claims like sub, roles, iss, exp), and signature',
        'Base64URL is encoding, not encryption: anyone can read the payload, so never put secrets in it',
        'The authorization server signs with its private key; the API verifies with the public key (from issuer-uri), so a changed payload is rejected; it also checks exp and iss',
        'A JWT cannot be cancelled before exp, so keep tokens short-lived',
        'CSRF tricks a browser into sending a request with its cookies automatically; a bearer header is never added automatically, so a stateless token API can disable CSRF, but cookie-session apps must keep it on',
      ],
      modelAnswer: {
        whatItIs:
          'A JWT is a signed token: header, payload of claims, and signature, each Base64URL-encoded. Anyone can read it, but only the issuer can create a valid one, because the API checks the signature with the issuer\'s public key, plus expiry and issuer.',
        goal:
          'Let the API trust identity and roles on every request without a session or a password, while keeping tokens secret-free and short-lived. CSRF protection is only needed when the browser sends credentials automatically, as with cookies.',
        bankingExample:
          'The token carries sub (customer id 1), roles [CUSTOMER], iss and exp. The bank API, configured as an OAuth2 resource server with issuer-uri, verifies it and builds an Authentication. Because the mobile app sends the token in a header that browsers never add on their own, the stateless API can disable CSRF; an internal admin site using session cookies must keep it.',
      },
    },
    {
      conceptId: 'med-spring-test-slices',
      topic: '@WebMvcTest, @DataJpaTest and @SpringBootTest',
      source: '06-mid-level/03-testing.md',
      questions: [
        'What is the difference between @WebMvcTest, @DataJpaTest and @SpringBootTest, and what is @MockitoBean for?',
        'You need to test that GET /api/accounts/99 returns a 404 ProblemDetail, that a repository query works on PostgreSQL, and that a failed transfer rolls back. Which kind of Spring test would you use for each, and why?',
        'Explain the test pyramid for a Spring Boot app, which Spring test annotations sit at each level, and why the bank uses Testcontainers instead of an in-memory database.',
      ],
      keyPoints: [
        '@WebMvcTest loads only the web layer (named controller, advice, JSON, validation, security filters); services are replaced with @MockitoBean mocks and requests sent with MockMvc',
        '@DataJpaTest loads only the JPA layer (entities, repositories, database); each test runs in a transaction that is rolled back',
        '@SpringBootTest loads the whole application; use it for a few important end-to-end paths, like proving a real rollback',
        '@MockitoBean puts a Mockito mock into the Spring context in place of the real bean (it replaces @MockBean in Boot 4); @Mock is for plain unit tests',
        'Testcontainers with @ServiceConnection runs a real PostgreSQL so SQL, Flyway migrations, locking and money types behave as in production; many different mock setups break context caching',
      ],
      modelAnswer: {
        whatItIs:
          '@WebMvcTest starts only the web slice, @DataJpaTest only the JPA slice, and @SpringBootTest the whole app. @MockitoBean registers a Mockito mock as a bean in the test context, so the layer under test runs for real while its dependencies are fake.',
        goal:
          'Test each layer at the right speed and depth without starting more than you need, following the pyramid: many unit tests, some slice tests, a few full integration tests on a real database.',
        bankingExample:
          'AccountControllerTest uses @WebMvcTest with @MockitoBean AccountService to check the 404 ProblemDetail and JSON fields. AccountRepositoryTest uses @DataJpaTest with a Testcontainers PostgreSQL. TransferIntegrationTest uses @SpringBootTest to prove a failed transfer leaves both balances unchanged.',
      },
    },
    {
      conceptId: 'med-actuator',
      topic: 'Actuator, health and metrics',
      source: '06-mid-level/04-logging-and-actuator.md',
      questions: [
        'What is Spring Boot Actuator, how does the health endpoint decide UP or DOWN, and how do you keep Actuator safe?',
        'The load balancer must stop sending customers to a copy of the bank whose database is gone, and ops want to count failed transfers. How would Actuator and Micrometer help with both?',
        'Explain health indicators, Micrometer meters and tags, changing a log level at runtime, and which Actuator endpoints must never be public.',
      ],
      keyPoints: [
        'Actuator adds /actuator endpoints (health, info, metrics, loggers, ...); only health is exposed over HTTP by default',
        'Health calls every HealthIndicator (database, disk, custom); if any is DOWN the app is DOWN and returns HTTP 503, which load balancers and Kubernetes act on',
        'Micrometer stores meters in a MeterRegistry: counters, gauges, timers, with tags; keep tag values few and fixed (no account ids)',
        'Log levels can be changed at runtime with POST /actuator/loggers/{name}, without a restart',
        'Expose the minimum, protect the rest with Spring Security or a separate management port, and never expose env or heapdump publicly',
      ],
      modelAnswer: {
        whatItIs:
          'Actuator is a Spring Boot module that adds endpoints for watching and managing a running app. Health combines health indicators into UP or DOWN; metrics come from Micrometer meters such as counters, gauges and timers.',
        goal:
          'Let people and tools see whether the app is healthy and how busy it is, and change log detail during an incident, without writing that code, while exposing as little as possible.',
        bankingExample:
          'The load balancer calls /actuator/health on port 8081; if PostgreSQL is unreachable the database indicator fails and it gets a 503. TransferService increments meterRegistry.counter("bank.transfers", "outcome", "insufficient_funds") and then rethrows, so the transaction still rolls back.',
      },
    },
    {
      conceptId: 'med-caching',
      topic: 'Caching',
      source: '06-mid-level/05-caching.md',
      questions: [
        'How does @Cacheable work behind the scenes, how do you keep cached data from going stale, and what should a bank never cache?',
        'Every screen of the mobile app loads the customer\'s profile from the database. Explain how you would add caching, keep it correct when the email changes, and which data you would refuse to cache.',
        'Explain cache hits, misses, eviction and TTL, the difference between a local cache like Caffeine and a shared one like Redis, and why caching a balance is dangerous.',
      ],
      keyPoints: [
        '@EnableCaching turns it on; @Cacheable works through a proxy: it builds a key from the arguments, returns the cached value on a hit (skipping the method), or runs the method and stores the result on a miss',
        'Keep it correct by evicting (@CacheEvict) or refreshing (@CachePut) on every write, plus a TTL as a safety net',
        'Use a real provider with size limits and TTL: Caffeine for one copy, Redis to share across copies (local caches go stale on other copies)',
        'Self-calls skip the proxy, so they are not cached; sync = true stops many threads computing the same missing value',
        'Never cache balances, recent history, or security decisions; cache DTOs, not entities',
      ],
      modelAnswer: {
        whatItIs:
          'A cache keeps the result of slow work so repeated requests can be answered from memory. With @Cacheable, a proxy looks up a key built from the arguments; a hit returns the stored value without running the method, a miss runs it and stores the result.',
        goal:
          'Take repeated, rarely changing reads off the database while never making a money or security decision on stale data, by evicting on writes and setting a TTL.',
        bankingExample:
          'CustomerService.getCustomer has @Cacheable(cacheNames = "customers", key = "#id", sync = true) and returns a CustomerResponse record; updateEmail has @CacheEvict for the same key. Caffeine uses maximumSize=10000,expireAfterWrite=10m. AccountService.getAccount is never cached, because it returns a balance.',
      },
    },
    {
      conceptId: 'med-async',
      topic: '@Async and background work',
      source: '06-mid-level/06-async-and-scheduling.md',
      questions: [
        'How does @Async work, and what are its main traps?',
        'A developer adds @Async to sendTransferNotice, but it still runs on the request thread, and later an email failure disappears without a trace. Explain how @Async works and what went wrong in both cases.',
        'Explain what happens when you call an @Async method, which thread runs it, and why it does not see the caller\'s transaction or logged-in user.',
      ],
      keyPoints: [
        '@EnableAsync turns it on; the call hits a proxy, which wraps it as a task, hands it to a task executor (thread pool, applicationTaskExecutor) and returns at once',
        'It is a proxy, so calling an @Async method from the same class runs it synchronously on the caller\'s thread',
        'The method runs on another thread, so it is outside the caller\'s transaction and security context (both are tied to the thread); pass ids or DTOs, not entities',
        'Exceptions from a void @Async method never reach the caller; handle them inside, or return a CompletableFuture',
        'Without @EnableAsync the annotation is silently ignored',
      ],
      modelAnswer: {
        whatItIs:
          '@Async makes a call run on a pool thread. The proxy turns the call into a task, hands it to Spring\'s task executor and returns immediately, so the caller keeps going.',
        goal:
          'Keep slow side work, like sending emails, off the customer\'s request, while remembering that it is independent work: no shared transaction or user, and errors must be handled where they happen.',
        bankingExample:
          'NotificationService.onTransferCompleted is @Async, so a slow email provider never delays the transfer response. If TransferService called its own @Async method with this.send(...), it would run on the request thread. Because the method is void, it catches and logs its own errors, and it receives a TransferCompletedEvent with ids instead of Account entities.',
      },
    },

    // ---------------- Part 7: Java concurrency ----------------
    {
      conceptId: 'med-process-thread',
      topic: 'Processes, threads, stack and heap',
      source: '07-java-concurrency/01-what-a-thread-is.md',
      questions: [
        'What is the difference between a process and a thread? What do threads share, and what is private to each one?',
        'Two customers send requests at the same moment to the same TransferService bean. Explain which data the two request threads share and which data each one has to itself, and why that matters.',
        'Explain stack vs heap, concurrency vs parallelism, and why a Spring Boot app keeps running after main() returns.',
      ],
      keyPoints: [
        'A process is a running program with its own memory; a thread is a line of work inside a process, and all threads of a process share its memory',
        'Each thread has its own stack (method calls, local variables, parameters); all threads share the heap (every object, including Spring beans)',
        'The OS scheduler can pause a thread at any moment, so the order of steps between threads is unpredictable',
        'Concurrency is many tasks in progress taking turns; parallelism is tasks running at the exact same instant on different cores',
        'The JVM exits only when all non-daemon threads finish; Tomcat\'s non-daemon threads keep the bank alive after main returns',
      ],
      modelAnswer: {
        whatItIs:
          'A process is a running program with its own memory, and a thread is one line of work inside it. Threads share the heap, where all objects live, but each has a private stack holding its method calls and local variables.',
        goal:
          'Know which data needs protection: anything on the heap that more than one thread can reach and change. Local variables are always safe; shared objects are not.',
        bankingExample:
          'Each copy of the bank is one process. Tomcat threads exec-1 and exec-4 both use the same singleton TransferService on the heap, but amount = 50.00 in one and 20.00 in the other live on their own stacks and never mix. A field in TransferService would be shared by both.',
      },
    },
    {
      conceptId: 'med-start-run-join',
      topic: 'Creating, starting and stopping threads',
      source: '07-java-concurrency/02-creating-and-running-threads.md',
      questions: [
        'What is the difference between start() and run() on a Thread? And what do join() and interrupt() do?',
        'A developer builds two statements with first.run(); second.run(); and every log line says "main". Then they switch to start() but print "All statements built" before the work is done. Explain both bugs.',
        'Explain how to create and run a thread correctly in Java, why Runnable is preferred over extending Thread, and how to stop a thread safely.',
      ],
      keyPoints: [
        'start() asks the JVM to create a new thread, which then calls run(); start() returns immediately',
        'Calling run() directly is a normal method call on the current thread: no new thread, no concurrency',
        'join() makes the caller wait until the other thread finishes (and makes its writes visible); a thread can be started only once',
        'Prefer Runnable: it separates the work from how it runs, so it can go to a thread, a pool or a virtual thread',
        'Stop politely with interrupt(); never swallow InterruptedException, restore the flag with Thread.currentThread().interrupt(); exceptions stay on the thread that threw them',
      ],
      modelAnswer: {
        whatItIs:
          'start() creates a real new thread that calls run() on its own stack and returns at once; calling run() yourself just runs the code on the current thread. join() waits for a thread to finish, and interrupt() sets a flag asking it to stop.',
        goal:
          'Actually run work concurrently, wait for results before using them, and stop threads safely without leaving objects half-changed.',
        bankingExample:
          'first.start(); second.start(); builds two statements at the same time on statement-worker-1 and -2, while first.run(); second.run(); builds them one after another on main. main must call first.join() and second.join() before printing "All statements built" and emailing them. On shutdown, workers catch InterruptedException, restore the flag and return.',
      },
    },
    {
      conceptId: 'med-race-conditions',
      topic: 'Race conditions',
      source: '07-java-concurrency/03-race-conditions-and-shared-data.md',
      questions: [
        'What is a race condition? Explain read-modify-write and check-then-act with banking examples.',
        'An account has 100.00 and two 80.00 withdrawals arrive at the same moment. Both succeed and the balance shows 20.00. Walk through how this happens step by step.',
        'Why isn\'t "balance = balance.add(amount)" thread-safe, why don\'t simple tests catch the problem, and what are the general ways to remove a race?',
      ],
      keyPoints: [
        'A race condition is a bug where the result depends on how threads\' steps happen to interleave; it needs shared, mutable data with at least one writer',
        'Read-modify-write (balance = balance.add(x), count++) is three steps, so two threads can read the same old value and one update is lost',
        'Check-then-act (if enough money, then subtract) breaks when the condition changes between the check and the act, so both withdrawals pass',
        'Races depend on timing, so a single test run usually passes; they show up only under load',
        'Fixes: don\'t share (locals, stateless beans), don\'t mutate (immutable records), or coordinate (locks, atomics, concurrent collections, database locks)',
      ],
      modelAnswer: {
        whatItIs:
          'A race condition happens when threads share mutable data and the result depends on timing. The two classic shapes are read-modify-write, where an update is lost, and check-then-act, where a check is out of date by the time the action happens.',
        goal:
          'Make shared data correct under any timing by removing one ingredient: sharing, mutability, or uncoordinated writes.',
        bankingExample:
          'Thread A and thread B both check 100.00 >= 80.00 and pass, both read 100.00 and compute 20.00, and both write 20.00: 160.00 paid out and one withdrawal lost. TransferService avoids races by keeping request data in locals and immutable TransferRequest records; the balance race between app copies is solved in the database.',
      },
    },
    {
      conceptId: 'med-synchronized-locks',
      topic: 'synchronized and ReentrantLock',
      source: '07-java-concurrency/04-synchronized-and-locks.md',
      questions: [
        'How does synchronized work, and when would you use ReentrantLock instead?',
        'Explain how marking Account.withdraw as synchronized stops two withdrawals from both succeeding, and why getBalance needs the same lock.',
        'Explain intrinsic locks, mutual exclusion, what "reentrant" means, and what extra features ReentrantLock gives you over synchronized.',
      ],
      keyPoints: [
        'Every object has an intrinsic lock; a synchronized method or block takes it on entry and releases it on exit, even on exceptions, so only one thread at a time runs the critical section',
        'The lock belongs to one object: threads on different accounts do not wait for each other; static synchronized locks the whole class',
        'Releasing and taking the same lock also makes writes visible, so readers must use the same lock too',
        'Reentrant: a thread that holds a lock can take it again without blocking itself',
        'ReentrantLock needs unlock() in finally but adds tryLock with a timeout, interruptible waiting and fairness; Java locks only work inside one process',
      ],
      modelAnswer: {
        whatItIs:
          'synchronized uses the object\'s built-in lock so only one thread at a time can run the protected code, and it releases the lock automatically. ReentrantLock does the same job explicitly, with extras like tryLock timeouts, interruptible waits and fairness.',
        goal:
          'Turn a check and an action into one step per object, with up-to-date values, using the simplest tool: synchronized for simple cases, ReentrantLock when you need to give up instead of waiting forever.',
        bankingExample:
          'With synchronized on Account.withdraw, thread B blocks until thread A has checked and subtracted, then sees 20.00 and gets InsufficientFundsException. getBalance is synchronized too so readers see the latest value. A transfer that must not hang on a busy account can use tryLock(2, SECONDS) and report "account busy".',
      },
    },
    {
      conceptId: 'med-volatile',
      topic: 'volatile and visibility',
      source: '07-java-concurrency/05-volatile-and-visibility.md',
      questions: [
        'What does volatile guarantee, and what does it not guarantee?',
        'An admin sets a transfersPaused flag in the singleton TransferService, but some request threads keep accepting transfers. Explain why that can happen and how volatile fixes it, and why volatile would not fix a counter.',
        'Explain why one thread might never see another thread\'s write, what happens-before means in plain words, and when volatile is the right tool.',
      ],
      keyPoints: [
        'Without synchronization, a thread may never see another thread\'s write, because of CPU caches, registers and reordering by the compiler, JIT and CPU',
        'volatile guarantees every read sees the latest write, and writes made before a volatile write are visible to a thread that reads it afterwards',
        'volatile does NOT make read-modify-write (count++) or check-then-act atomic; use a lock or an atomic class for those',
        'Happens-before rules: unlock -> lock of the same lock, volatile write -> read, start(), join(), final fields after the constructor',
        'Good uses: on/off flags and publishing a new immutable object by swapping one reference (copy and replace)',
      ],
      modelAnswer: {
        whatItIs:
          'volatile is a field keyword that guarantees visibility: every read sees the latest write, and everything written before a volatile write is visible after reading it. It gives no "one thread at a time" protection.',
        goal:
          'Share simple flags and published references between threads correctly without locks, and know that compound actions still need a lock or an atomic class.',
        bankingExample:
          'private volatile boolean transfersPaused lets pauseTransfers() on an admin thread stop transfers on every request thread right away. The hourly fee table is rebuilt and swapped in with feesByCurrency = Map.copyOf(fresh). A volatile long counter with ++ would still lose updates.',
      },
    },
    {
      conceptId: 'med-atomic-cas',
      topic: 'Atomic classes and CAS',
      source: '07-java-concurrency/06-atomic-classes.md',
      questions: [
        'How do atomic classes like AtomicLong work without locks, and when are they not enough?',
        'AccountNumberGenerator uses "next++" on a long field and two customers got the same account number. Explain the bug, how AtomicLong fixes it, and why the real bank still uses a database sequence.',
        'Explain compare-and-set (CAS), lock-free updates, when LongAdder is better than AtomicLong, and why functions passed to updateAndGet must have no side effects.',
      ],
      keyPoints: [
        'Atomic classes (AtomicInteger, AtomicLong, AtomicBoolean, AtomicReference) make single-value updates atomic and visible',
        'They use the CPU\'s compare-and-set in a loop: read, compute, set only if nobody changed it meanwhile, otherwise retry; no thread blocks another (lock-free)',
        'LongAdder spreads updates over several cells and is better for very busy counters that are mostly written',
        'updateAndGet functions may run more than once under contention, so they must be side-effect free',
        'They protect one variable only; rules across several values need a lock or a database transaction, and in-memory counters are per process (restarts, several copies)',
      ],
      modelAnswer: {
        whatItIs:
          'Atomic classes wrap one value and offer operations that happen in one indivisible step. They use compare-and-set: "if the value is still X, make it Y", retrying if another thread got there first, so threads never block each other.',
        goal:
          'Correct and fast updates of a single counter, flag or reference, while remembering that multi-value rules need a lock or a transaction and that unique numbers across restarts and app copies come from the database.',
        bankingExample:
          'AccountNumberGenerator with AtomicLong.incrementAndGet() hands out ACC-1001 and ACC-1002 even when two customers open accounts at once; one CAS fails and retries. alertSent.compareAndSet(false, true) sends the daily-limit alert exactly once. The counter restarts at 1000 and differs per app copy, so the real bank uses a database sequence.',
      },
    },
    {
      conceptId: 'med-thread-pools',
      topic: 'ExecutorService and thread pools',
      source: '07-java-concurrency/09-executorservice-and-thread-pools.md',
      questions: [
        'Why use a thread pool instead of creating threads, and how do you shut an ExecutorService down properly?',
        'The bank must build 10,000 monthly statements. What goes wrong if you start one thread per account, and how would you do it with a pool, including shutdown and error handling?',
        'Explain what happens when you submit a task to a ThreadPoolExecutor, the difference between fixed and cached pools, and why production pools are often bounded.',
      ],
      keyPoints: [
        'A pool creates a limited number of threads once and reuses them for many tasks from a queue; platform threads are expensive and unlimited threads exhaust memory and the database',
        'Submit flow: below the core size start a thread; otherwise queue the task; if the queue is full grow up to the maximum; then apply the rejection policy',
        'Fixed pools have an unbounded queue; cached pools create threads without a real limit; production pools often use a bounded queue and a policy like CallerRunsPolicy',
        'Shut down with shutdown(), awaitTermination(...), then shutdownNow() (which interrupts); or close() in try-with-resources since Java 19; unshut pools keep the JVM alive',
        'Exceptions from submit() are stored in the Future and lost unless you call get(); in Spring, define the pool once as a bean, never per call',
      ],
      modelAnswer: {
        whatItIs:
          'A thread pool, used through ExecutorService, keeps a limited set of threads and reuses them to run tasks taken from a queue. A ThreadPoolExecutor grows to its core size, then queues, then grows to its maximum, then rejects.',
        goal:
          'Avoid creating expensive threads over and over, cap how much runs at once, and manage the work as one unit: submit, collect results, and shut down cleanly.',
        bankingExample:
          'Statements for 10,000 accounts run on Executors.newFixedThreadPool(4), so the database sees at most 4 statement queries at once. Each task catches and logs its own errors; then the code calls shutdown(), waits up to 30 minutes with awaitTermination, and calls shutdownNow() if needed. In the Spring app the pool is a @Bean with destroyMethod = "shutdown".',
      },
    },

    // ---------------- Part 9: testing ----------------
    {
      conceptId: 'med-test-pyramid',
      topic: 'Why we test and the test pyramid',
      source: '09-testing/01-why-we-test-and-the-test-pyramid.md',
      questions: [
        'Why do we write automated tests, and what is the test pyramid?',
        'A team\'s test suite is mostly slow end-to-end tests that sometimes fail for no reason, so people just re-run them. What is wrong with that, and how would you reshape it?',
        'Explain the difference between unit, integration and end-to-end tests, the trade-off between them, and the rule "test each rule at the lowest level that can prove it".',
      ],
      keyPoints: [
        'Automated tests catch mistakes early, stop regressions, make refactoring safe, document behavior, and let CI release with confidence',
        'Unit tests check one class alone; integration tests check parts together (slices or full app with a database); end-to-end tests check the whole running system from outside',
        'Bigger tests prove more but are slower, harder to debug, more often flaky, and cost more to keep',
        'The pyramid: many unit tests, some integration tests, few end-to-end tests; the ice cream cone (mostly E2E) is the shape to avoid',
        'Flaky tests teach people to ignore red builds; fix or remove them quickly',
      ],
      modelAnswer: {
        whatItIs:
          'Automated tests are code that runs your code and checks the result on every change. The test pyramid says to write many fast unit tests, fewer integration tests, and only a few end-to-end tests.',
        goal:
          'High confidence from a suite that is fast, reliable and points straight at problems, by testing each rule at the lowest level that can prove it.',
        bankingExample:
          'Every balance rule is a unit test on Account (one cent over the balance is refused); one @WebMvcTest checks that the refusal becomes a 422 ProblemDetail; one @SpringBootTest proves a failed transfer changes nothing in PostgreSQL; a few smoke tests check the deployed app answers.',
      },
    },
    {
      conceptId: 'med-arrange-act-assert',
      topic: 'Arrange, Act, Assert',
      source: '09-testing/03-arrange-act-assert.md',
      questions: [
        'What is the Arrange, Act, Assert pattern, and how many assertions should a test have?',
        'A test called transferTest deposits, withdraws, asserts, deposits again, withdraws again and asserts again. What is wrong with it, and how would you rewrite it?',
        'Explain each step of Arrange-Act-Assert, how it relates to Given-When-Then, and what does not belong inside a test method.',
      ],
      keyPoints: [
        'Arrange sets up the objects and data (the fixture), Act performs one action, Assert checks the result',
        'Given-When-Then is the same shape in business words',
        'Several assertions are fine when they all check one behavior; several behaviors mean several tests',
        'No if, loops or try/catch around the logic, and no copying the code\'s formula into the expected value; write plain numbers like "70.00"',
        'No Act-Assert-Act-Assert chains; for exceptions use catchThrowable to keep three steps, or assertThatThrownBy labeled Act + Assert',
      ],
      modelAnswer: {
        whatItIs:
          'Arrange, Act, Assert is a shape for every test: set up the situation, do one action, check the outcome. Given-When-Then says the same thing in business words.',
        goal:
          'Make every test easy to read and make a failure point at exactly one behavior, with no logic in the test that could itself be wrong.',
        bankingExample:
          'transferTest becomes three tests: withdrawReducesBalance (100.00 minus 30.00 is 70.00), withdrawingExactlyTheBalanceLeavesZero, and refusedWithdrawalLeavesBalanceUnchanged, which asserts both the InsufficientFundsException and the unchanged 100.00 because together they are one behavior.',
      },
    },
    {
      conceptId: 'med-edge-cases',
      topic: 'Edge cases and exceptions',
      source: '09-testing/05-edge-cases-and-exceptions.md',
      questions: [
        'How do you choose which cases to test? Explain equivalence partitioning and boundary value analysis, and what a failure test must check besides the exception.',
        'Account.withdraw refuses when balance.compareTo(amount) < 0. Which withdrawal amounts would you test on a 100.00 balance, and what bug would each catch?',
        'Explain how you would test the bank\'s "no" cases (insufficient funds, unknown account, above the limit, negative amounts) and at which level each belongs.',
      ],
      keyPoints: [
        'Equivalence partitioning: one test per group of inputs the code treats the same (less than, exactly, more than the balance)',
        'Boundary value analysis: test exactly at each limit and one step either side (99.99, 100.00, 100.01; limit 10,000.00 and 10,000.01) to catch off-by-one bugs like < vs <=',
        'Check the exact exception type (and message when it matters), never something as broad as RuntimeException',
        'Also check that the refused action changed nothing: balance unchanged, verify(..., never()).save(...)',
        'Test each refusal where it lives: Account for funds, services for missing accounts and limits, a Validator for bad amounts, the controller once for the 400',
      ],
      modelAnswer: {
        whatItIs:
          'Edge cases are inputs at the limits where the code makes a decision. Partitioning picks one test per group of inputs; boundary analysis tests exactly at each limit and one step either side. A good failure test checks the exception and that nothing changed.',
        goal:
          'Cover the decisions in the code with few tests, focused where off-by-one bugs hide and where money is at stake.',
        bankingExample:
          'On a 100.00 balance, test 99.99 (allowed), 100.00 (allowed, leaves 0.00; catches < turned into <=) and 100.01 (refused with InsufficientFundsException, balance still 100.00). Test the transfer limit at 10,000.00 and 10,000.01, and DepositRequest with -50.00, 0 and null using a Validator.',
      },
    },
    {
      conceptId: 'med-test-doubles',
      topic: 'Test doubles and Mockito stubbing',
      source: '09-testing/08-mockito-basics.md',
      questions: [
        'What is a test double? Name the kinds, explain the difference between a stub and a mock, and how when(...).thenReturn(...) works.',
        'You want to unit test AccountService.getAccount without a database. Explain why you would mock AccountRepository instead of writing a fake by hand, and how the stubbing actually works.',
        'Explain dummies, stubs, spies, mocks and fakes, the default answers of an un-stubbed mock, and the argument-matcher "all or nothing" rule.',
      ],
      keyPoints: [
        'A test double stands in for a real dependency: dummy (fills a parameter), stub (prepared answers), spy (real object that records calls), mock (records calls to verify), fake (simpler working version)',
        'A stub supplies answers and you check the result (state verification); a mock records calls and you check the calls',
        'when(mock.findById(1L)) records the call as the most recent one; thenReturn attaches the answer; arguments match by equals (watch BigDecimal scale)',
        'An un-stubbed method returns empty defaults (null, 0, false, empty, Optional.empty()), which can make a wrong stub look like "not found"',
        'If one argument uses a matcher, all must (eq(1L), any()); hand fakes suit small interfaces like FeeCalculator, but JpaRepository has dozens of methods',
      ],
      modelAnswer: {
        whatItIs:
          'A test double is an object that stands in for a real dependency in a test: a dummy, stub, spy, mock or fake. Mockito creates them at runtime; with when(...).thenReturn(...) it remembers the call made on the mock and attaches a prepared answer to it.',
        goal:
          'Test one class alone, fast, with full control over what its dependencies do, while keeping simple objects real so the real rules run.',
        bankingExample:
          'In AccountServiceTest, AccountRepository is a stub: when(accountRepository.findById(1L)).thenReturn(Optional.of(account)) feeds a real Account. TransactionRepository is a dummy in getAccount tests. A hand fake would have to implement every JpaRepository method; a one-method FeeCalculator can just be the lambda amount -> new BigDecimal("1.00").',
      },
    },
    {
      conceptId: 'med-mockito-verify',
      topic: 'Mockito in practice: verify, @InjectMocks, strict stubs',
      source: '09-testing/09-mockito-in-practice.md',
      questions: [
        'What do @Mock, @InjectMocks and MockitoExtension do, what is the @InjectMocks trap, and how do you use verify to check what a service did?',
        'A test for AccountService.deposit uses @InjectMocks and fails with a NullPointerException at Instant.now(clock). Another test only checks the returned balance and misses that no history row was saved. Explain both problems and the fixes.',
        'Explain strict stubs, verify with times and never, verifyNoInteractions, and the rule "stub reads, verify writes".',
      ],
      keyPoints: [
        'MockitoExtension creates fresh @Mock fields before each test and checks for stubbing mistakes after it',
        '@InjectMocks uses the largest constructor and silently passes null for parameters with no matching mock, so build the class by hand when it needs a real Clock or BankProperties',
        'verify(mock, times(1)).save(...), never(), and verifyNoInteractions check the effects on dependencies, especially that error paths write nothing',
        'Strict stubs fail a test for an unused stub (UnnecessaryStubbingException) or a stub called with other arguments (PotentialStubbingProblem); don\'t switch to lenient to make it pass',
        'Stub reads, verify writes; thenThrow tests failure paths, and void methods use doThrow(...).when(mock)',
      ],
      modelAnswer: {
        whatItIs:
          'MockitoExtension plugs Mockito into JUnit: it creates a new mock for every @Mock field and builds the @InjectMocks object before each test. verify checks afterwards which calls were made on a mock and how many times.',
        goal:
          'Check both what a service returns and what it does to its dependencies, without hidden nulls from @InjectMocks and without leftover or mismatched stubs.',
        bankingExample:
          'AccountService needs a real fixed Clock, so the test builds it in @BeforeEach instead of @InjectMocks, which would pass null. depositAddsToBalanceAndSavesOneHistoryRow asserts the 150.00 balance and verify(transactionRepository, times(1)).save(any(Transaction.class)); a deposit to an unknown account uses verify(transactionRepository, never()).save(any()).',
      },
    },
    {
      conceptId: 'med-test-lifecycle',
      topic: 'Test lifecycle and setup',
      source: '09-testing/06-test-lifecycle-and-setup.md',
      questions: [
        'What is the difference between @BeforeEach and @BeforeAll, and why does JUnit create a new test instance for every test?',
        'A test class keeps an Account in a static field and changes its balance in several tests, and the tests pass or fail depending on order. Explain why, and how JUnit\'s lifecycle should be used instead.',
        'Explain the order in which JUnit calls @BeforeAll, @BeforeEach, the test, @AfterEach and @AfterAll, and what @Nested adds.',
      ],
      keyPoints: [
        'By default JUnit creates a new instance of the test class for each test method, so instance fields are never shared and tests are independent',
        'Order: @BeforeAll once, then for each test a new instance, @BeforeEach, the test, @AfterEach (even on failure); finally @AfterAll',
        '@BeforeAll runs before any instance exists, so it must be static, and static fields are shared by all tests; use it only for slow things that are safe to share, like a Validator',
        'Never rely on test order; each test sets up what it needs',
        '@Nested groups tests by situation (outer @BeforeEach runs, then inner), and @DisplayName makes the report read like a specification',
      ],
      modelAnswer: {
        whatItIs:
          '@BeforeEach runs before every test on a fresh instance of the test class; @BeforeAll runs once per class, before any instance exists, so it must be static. JUnit\'s per-method lifecycle gives every test its own object.',
        goal:
          'Fresh, independent state for each test so tests can run in any order, with one place for shared setup and a safe place for slow, shareable setup.',
        bankingExample:
          'AccountTest creates a new Account in @BeforeEach, so a test that withdraws 100.00 cannot leave the next test with a zero balance. A @Nested "with a balance of 100.00" group adds the deposit in its own @BeforeEach. TransferRequestTest builds one Validator in a static @BeforeAll because it is thread-safe and holds no per-test data.',
      },
    },
  ],
};
