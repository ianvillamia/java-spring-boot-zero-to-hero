# Part 6 · Mid level — Part Quiz

Questions for [learning/06-mid-level](../learning/06-mid-level). Format: see [README.md](README.md).

## pq6-cglib

- type: identification
- lesson: 6.1
- clue: The library Spring Boot uses to generate a runtime subclass of NoteService, so a transaction can start around its methods before your code runs. (an acronym)
- answer: `CGLIB`
- explanation: That subclass is the proxy NoteController receives; its class name ends in $$SpringCGLIB$$0.

## pq6-transactional-traps

- type: recall
- lesson: 6.1
- question: In which situations does @Transactional on a NoteService method silently not apply?
- model_answer: Its behaviour only runs when a call passes through the proxy. So it doesn't apply to a self-call on this, like
  importNotes calling this.saveAll; to private or final methods; to a NoteService made with new; or to calls made
  inside @PostConstruct, before the proxy exists.
- key_points:
  - A self-call on this skips the proxy (importNotes calling this.saveAll)
  - Private or final methods can't be overridden by the proxy
  - Objects made with new, and calls inside @PostConstruct

## pq6-security-filter-chain

- type: identification
- lesson: 6.2
- clue: The type of the bean you declare in SecurityConfig to say which Notes URLs need which role, switch on HTTP Basic, and keep the server stateless.
- answer: `SecurityFilterChain`
- explanation: Spring Security runs this chain of checks on every request before NoteController; the first matching rule wins.

## pq6-authn-vs-authz

- type: recall
- lesson: 6.2
- question: In the Notes app, what separates a 401 Unauthorized answer from a 403 Forbidden one?
- model_answer: 401 means authentication failed, "we don't know who you are": no password, or a wrong one. 403 means
  authorization failed, "we know who you are, but you may not do this": Ana signed in fine but isn't an admin,
  so DELETE /notes/1 is refused.
- key_points:
  - 401: not authenticated (no login or a wrong password)
  - 403: signed in, but the role isn't allowed
  - Ana deleting a note gets 403; a stranger gets 401

## pq6-web-mvc-test

- type: identification
- lesson: 6.3
- clue: The test annotation that starts only Spring's web layer for NoteController, so MockMvc can check status codes, JSON, validation and security without a real server.
- answer: `@WebMvcTest`
- explanation: NoteService is replaced by a Mockito fake, and your security rules need @Import(SecurityConfig.class).

## pq6-test-pyramid

- type: recall
- lesson: 6.3
- question: What goes at each level of the test pyramid, using the Notes app's tests as examples?
- model_answer: Many fast unit tests at the bottom, like NoteServiceTest with a Mockito NoteRepository. Some slice tests in
  the middle, like NoteControllerTest checking the web layer alone. A few slower tests of the whole app with a
  real database at the top, which Part 9 adds.
- key_points:
  - Many fast unit tests (NoteServiceTest)
  - Some slice tests of one layer (NoteControllerTest)
  - A few full-app tests with a real database (Part 9)

## pq6-real-postgres

- type: recall
- lesson: 6.3
- question: NoteServiceTest and NoteControllerTest both pass. Why can a broken query in NoteRepository still reach
  production?
- model_answer: Neither test runs any SQL. The unit test fakes NoteRepository with Mockito, and the web test fakes
  NoteService and starts no database at all. Only a test against a real database catches a broken query; Part 9
  adds those.
- key_points:
  - The unit test fakes NoteRepository, so no SQL runs
  - The web test fakes NoteService and has no database
  - A real-database test (Part 9) is needed for queries

## pq6-micrometer

- type: identification
- lesson: 6.4
- clue: The metrics library behind /actuator/metrics that counts and times every request to /notes, sliced by tags like status and uri.
- answer: `Micrometer`
- explanation: It records http.server.requests on its own; add tags like status:409 to the URL to slice the numbers.

## pq6-actuator-safety

- type: recall
- lesson: 6.4
- question: How does the Notes app keep its Actuator endpoints safe?
- model_answer: It shares only health and metrics over HTTP. SecurityConfig lets anyone call /actuator/health, and
  everything else under /actuator/** needs the ADMIN role. Sensitive endpoints like env and heapdump are never
  exposed publicly.
- key_points:
  - Expose only what you use (health, metrics)
  - Health is open; the rest of /actuator needs ADMIN
  - Never expose env or heapdump publicly

## pq6-health-down-503

- type: recall
- lesson: 6.4
- question: What HTTP status does /actuator/health return when the Notes app is DOWN?
- model_answer: 503 Service Unavailable. If any health indicator, like the one for the Notes database, says DOWN, the
  whole app is DOWN. Platforms read that status and stop sending users to that copy until it recovers.
- key_points:
  - DOWN returns 503 Service Unavailable
  - One DOWN indicator (like the database) makes the whole app DOWN
  - Platforms stop routing users to that copy

## pq6-what-to-log

- type: recall
- lesson: 6.4
- question: Where is the line between a useful NoteService log line and a leak?
- model_answer: Log what happened and to which note id, like "Created note 1" or a refused duplicate, plus slow
  timings and unexpected errors with their stack trace. Never log passwords, Authorization headers, tokens, or a
  note's title and content, because notes are private.
- key_points:
  - What happened, and the note's id
  - Unexpected errors with the exception
  - Never passwords, Authorization headers, tokens or note text

## pq6-cacheable

- type: identification
- lesson: 6.5
- clue: Put on NoteService.getNote so the answer for each id is stored, and the next GET /notes/1 skips the method and its SQL. Needs @EnableCaching.
- answer: `@Cacheable`
- explanation: It works through a proxy, so a self-call inside NoteService is not cached.

## pq6-stale-cache

- type: recall
- lesson: 6.5
- question: GET /notes/1 is cached. After PUT /notes/1 renames the note, GET /notes/1 still shows the old title. How
  do you fix it?
- model_answer: The update changed the database but not the cached copy, so the cache serves a stale answer. Put
  @CacheEvict(cacheNames = "notes", key = "#id") on updateNote and deleteNote, so the next read misses and loads the
  new title. A TTL is a safety net for any eviction you miss.
- key_points:
  - The cached copy went stale after the update
  - @CacheEvict on every write (updateNote, deleteNote)
  - A TTL as a safety net

## pq6-what-not-to-cache

- type: recall
- lesson: 6.5
- question: In the Notes app, what should not be cached?
- model_answer: The GET /notes list, because every create, update and delete changes it. Anything a security decision
  uses, like a user's roles, because a stale copy could let someone in. And entities like Note: cache the
  NoteResponse record instead.
- key_points:
  - The note list, which changes on every write
  - Security decisions, like roles
  - Entities; cache DTOs instead

## pq6-what-to-cache

- type: recall
- lesson: 6.5
- question: In the Notes app, what is worth caching?
- model_answer: Data that is read often, changes rarely, and is fine if a few seconds old: one note's NoteResponse, or
  lookup data that almost never changes. Cache small DTOs, not entities.
- key_points:
  - Read often, changed rarely, fine if a little old
  - One note's NoteResponse
  - Cache DTOs, not entities

## pq6-enable-async

- type: identification
- lesson: 6.6
- clue: Put it once on a configuration class. Without it, the background notification in NoteService still runs on the request thread, and POST /notes takes 3 seconds.
- answer: `@EnableAsync`
- explanation: Every @Enable... annotation switches a feature on; without it the matching method annotations are silently ignored.

## pq6-async-call

- type: recall
- lesson: 6.6
- question: What happens when NoteService calls NotificationService.noteCreated, and noteCreated is an @Async method?
- model_answer: The call hits NotificationService's proxy, which wraps it as a task, hands it to an executor and
  returns at once, so createNote finishes and the user gets 201. A pool thread such as task-1 runs the real method
  later. It only works with @EnableAsync.
- key_points:
  - The proxy hands the call to an executor as a task
  - The caller continues at once (POST /notes stays fast)
  - A pool thread runs the real method

## pq6-scheduled-copies

- type: recall
- lesson: 6.6
- question: The Notes app runs as three copies. What happens to NoteCleanupJob's nightly @Scheduled run?
- model_answer: Every copy runs every timer, so the cleanup runs three times a night. A repeated delete is harmless,
  but a job with side effects, like sending emails, must run once: run it on one copy only, or use a database lock.
- key_points:
  - Each copy runs the schedule, so the job runs once per copy
  - Harmless for a repeated delete, not for emails
  - Run it on one copy, or use a database lock
