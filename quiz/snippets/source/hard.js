// Source for code/hard.json. Edit here, then run: npm run code
// Each snippet is code from the course's banking app with 1 to 3 blanks,
// marked [[1]], [[2]], [[3]] in the code. For each blank: the answer, other
// accepted answers, and a hint. Every filled-in line must appear in the lesson.
// Hard = part 08 plus the deepest topics from parts 05, 06, 07 and 09.
export default {
  level: 'hard',
  title: 'Hard',
  parts: ['08-senior', '05-data', '06-mid-level', '07-java-concurrency', '09-testing'],
  snippets: [
    {
      conceptId: 'code-hard-requires-new',
      title: 'A notebook that survives a rollback',
      task: 'Fill in the blanks so the notebook is saved in its own transaction, even when its starter notes roll back.',
      source: '05-data/03-transactions.md',
      language: 'java',
      code: `@Service
public class NotebookCreator {

    private final NotebookRepository notebookRepository;

    public NotebookCreator(NotebookRepository notebookRepository) {
        this.notebookRepository = notebookRepository;
    }

    @Transactional([[1]] = Propagation.[[2]])
    public Notebook create(String name) {
        return notebookRepository.save(new Notebook(name));
    }
}`,
      blanks: [
        { answer: 'propagation', accepted: [], hint: 'The @Transactional attribute that says how this method joins, or does not join, the caller\'s transaction.' },
        { answer: 'REQUIRES_NEW', accepted: [], hint: 'Pause the caller\'s transaction and start a fresh one that commits on its own.' },
      ],
      explanation: {
        whatItIs:
          'Propagation decides what happens when a @Transactional method is called while a transaction is already running. The default, REQUIRED, joins it. REQUIRES_NEW suspends it and starts a separate one.',
        goal:
          'Some work must be kept even when the main work fails. Its own transaction commits whatever happens to the caller, as long as it lives in a different bean.',
        bankingExample:
          'A method creates Trip through NotebookCreator, then adds Flights, Hotel and the taken Groceries. The notes roll back, but Trip stays, because NotebookCreator committed it separately.',
      },
    },
    {
      conceptId: 'code-hard-rollback-checked',
      title: 'Rollback on a checked exception',
      task: 'Fill in the blank so an IOException also rolls back the note that was just inserted.',
      source: '06-mid-level/01-aop-and-proxies.md',
      language: 'java',
      code: `@Transactional([[1]] = Exception.class)
public NoteResponse createNoteWithBackup(CreateNoteRequest request) throws IOException {
    NoteResponse note = createNote(request);
    Files.writeString(backupFolder.resolve(note.id() + ".txt"), note.content());
    return note;
}`,
      blanks: [
        { answer: 'rollbackFor', accepted: [], hint: 'The @Transactional attribute that lists extra exception types that must undo the transaction.' },
      ],
      explanation: {
        whatItIs:
          'By default Spring rolls back only for unchecked exceptions (RuntimeException and Error). A checked exception thrown out of the method still commits, unless you list it with rollbackFor.',
        goal:
          'Avoid half-finished changes. Either add rollbackFor = Exception.class, or use unchecked exceptions for business errors, as DuplicateNoteTitleException does.',
        bankingExample:
          'The note row is inserted, then writing the backup file fails with an IOException. Without rollbackFor the note is committed with no backup; with it, the insert is undone too.',
      },
    },
    {
      conceptId: 'code-hard-lock-ordering',
      title: 'Avoiding a deadlock with lock ordering',
      task: 'Fill in the blanks so both transfers always lock the two accounts in the same order.',
      source: '07-java-concurrency/04-synchronized-and-locks.md',
      language: 'java',
      code: `public void transfer(Account from, Account to, BigDecimal amount) {
    // Always lock the account with the smaller account number first
    Account first  = from.getAccountNumber().[[1]](to.getAccountNumber()) < 0 ? from : to;
    Account second = (first == from) ? to : from;

    synchronized ([[2]]) {
        synchronized ([[3]]) {
            from.withdraw(amount);    // reentrant: this thread already holds from's lock
            to.deposit(amount);
        }
    }
}`,
      blanks: [
        { answer: 'compareTo', accepted: [], hint: 'The String method that says which text sorts earlier: a negative number means "this one comes before".' },
        { answer: 'first', accepted: [], hint: 'The account picked by the ordering rule above, which must be locked before the other one.' },
        { answer: 'second', accepted: [], hint: 'The other account, locked only while already holding the outer lock.' },
      ],
      explanation: {
        whatItIs:
          'A deadlock happens when thread A holds lock 1 and waits for lock 2, while thread B holds lock 2 and waits for lock 1. Both wait forever. Taking locks in one fixed order makes that cycle impossible.',
        goal:
          'Transfers in opposite directions between the same two accounts must never freeze each other. Sorting by account number gives every thread the same order.',
        bankingExample:
          'Ana sends ACC-1002 money from ACC-1001 while Ben sends the other way. Both threads lock ACC-1001 first, so one waits briefly and then runs; neither gets stuck.',
      },
    },
    {
      conceptId: 'code-hard-concurrent-compute',
      title: 'An atomic daily limit with ConcurrentHashMap',
      task: 'Fill in the blanks so the daily withdrawal total is checked and updated in one atomic step per account.',
      source: '07-java-concurrency/07-hashmap-vs-concurrenthashmap.md',
      language: 'java',
      code: `private final [[1]]<Long, BigDecimal> withdrawnToday = new ConcurrentHashMap<>();

private void checkDailyLimit(Long accountId, BigDecimal amount) {
    withdrawnToday.[[2]](accountId, (id, sofar) -> {
        BigDecimal newTotal = (sofar == null ? BigDecimal.ZERO : sofar).add(amount);
        if (newTotal.compareTo(bankProperties.dailyWithdrawalLimit()) > 0) {
            throw new IllegalArgumentException("Daily withdrawal limit reached");
        }
        return newTotal;
    });
}`,
      blanks: [
        { answer: 'ConcurrentHashMap', accepted: [], hint: 'The thread-safe map class from java.util.concurrent, the same one created on the right.' },
        { answer: 'compute', accepted: [], hint: 'Reads the old value, runs the lambda, and stores the result as one atomic step for this key.' },
      ],
      explanation: {
        whatItIs:
          'ConcurrentHashMap is a map many threads can use at once. compute(key, fn) runs read, change and write for one key as a single atomic step; other threads using the same key wait.',
        goal:
          'A get then put on a shared map is a race: two threads can both read the old total and both pass the check. compute closes that gap without locking the whole map.',
        bankingExample:
          'The daily limit is 1000.00 and ACC-1001 has withdrawn 900.00. Two 100.00 withdrawals arrive at once: compute lets the first reach 1000.00 and refuses the second.',
      },
    },
    {
      conceptId: 'code-hard-completable-future',
      title: 'Two calls in parallel with CompletableFuture',
      task: 'Fill in the blanks so a failed accounts call falls back to an empty list, both results are combined, and the request never hangs.',
      source: '07-java-concurrency/10-future-and-completablefuture.md',
      language: 'java',
      code: `public OverviewResponse getOverview(Long customerId) {
    CompletableFuture<CustomerResponse> customer = CompletableFuture
            .supplyAsync(() -> customerService.getCustomer(customerId), overviewPool);

    CompletableFuture<List<AccountResponse>> accounts = CompletableFuture
            .supplyAsync(() -> accountService.getAccountsByOwner(customerId), overviewPool)
            .[[1]](ex -> List.of());

    return customer
            .[[2]](accounts, OverviewResponse::new)
            .[[3]](2, TimeUnit.SECONDS)
            .join();
}`,
      blanks: [
        { answer: 'exceptionally', accepted: [], hint: 'Replaces a failure with a value, so the rest of the chain can go on.' },
        { answer: 'thenCombine', accepted: [], hint: 'Waits for this future and another one, then merges both results with a function.' },
        { answer: 'orTimeout', accepted: [], hint: 'Fails the future if it is not done within the given time.' },
      ],
      explanation: {
        whatItIs:
          'CompletableFuture is a result that arrives later. supplyAsync starts work on a pool, and methods like thenCombine and exceptionally describe what to do next without blocking a thread until the final join().',
        goal:
          'Run independent slow calls at the same time so the page takes as long as the slowest call, not the sum, and decide up front what happens on errors and timeouts.',
        bankingExample:
          'The overview loads the customer and the accounts in parallel. If the accounts call fails, the page still shows the profile with an empty list. After 2 seconds the request stops waiting.',
      },
    },
    {
      conceptId: 'code-hard-stateless-singleton',
      title: 'A thread-safe singleton service',
      task: 'Fill in the blanks so the shared formatter is safe for all threads and each call builds its text in its own object.',
      source: '07-java-concurrency/12-concurrency-in-spring.md',
      language: 'java',
      code: `@Service
@RequiredArgsConstructor
public class StatementService {

    private static final [[1]] DATE =
            DateTimeFormatter.ofPattern("yyyy-MM-dd").withZone(ZoneOffset.UTC);

    private final TransactionRepository transactionRepository;

    @Transactional(readOnly = true)
    public String buildStatement(Long accountId) {
        List<Transaction> rows = transactionRepository.findByAccountIdOrderByCreatedAtDesc(accountId);
        [[2]] text = new StringBuilder();
        for (Transaction row : rows) {
            text.append(DATE.format(row.getCreatedAt()))
                .append(' ').append(row.getType())
                .append(' ').append(row.getAmount())
                .append('\\n');
        }
        return text.toString();
    }
}`,
      blanks: [
        { answer: 'DateTimeFormatter', accepted: [], hint: 'An immutable java.time class for turning dates into text. Unlike SimpleDateFormat it is safe to share.' },
        { answer: 'StringBuilder', accepted: ['var'], hint: 'A text builder kept in a local variable, so every call and thread gets its own.' },
      ],
      explanation: {
        whatItIs:
          'A Spring bean is a singleton: one object shared by every request thread. It is safe when its fields are final and immutable, and all per-request data lives in parameters and local variables.',
        goal:
          'Avoid the classic bugs of mutable fields in a bean: a shared SimpleDateFormat that garbles dates, a HashMap that breaks, or a field that one request overwrites while another is reading it.',
        bankingExample:
          'Two customers download statements at the same time. Each call gets its own StringBuilder, and both share the immutable DATE formatter, so neither statement shows the other customer\'s rows.',
      },
    },
    {
      conceptId: 'code-hard-strategy-map',
      title: 'The strategy pattern with a bean map',
      task: 'Fill in the blanks so Spring injects every note formatter by name and the right one is picked for the format.',
      source: '08-senior/01-design-patterns-in-spring.md',
      language: 'java',
      code: `@Service
public class NoteService {
    private final NoteRepository noteRepository;
    private final [[1]] formatters; // {"PLAIN"=..., "MARKDOWN"=...}

    // constructor: Spring passes in every NoteFormatter bean, keyed by bean name

    @Transactional
    public NoteResponse createNote(CreateNoteRequest request, String format) {
        NoteFormatter formatter = Optional.ofNullable(formatters.[[2]](format))
                .orElseThrow(() -> new IllegalArgumentException("Unknown format: " + format));
        String title = request.title().trim();
        // ... the duplicate-title check from Part 3 stays here
        String content = formatter.[[3]](title, request.content());
        Note saved = noteRepository.save(new Note(title, content));
        return NoteResponse.from(saved);
    }
}`,
      blanks: [
        { answer: 'Map<String, NoteFormatter>', accepted: [], hint: 'A map type: bean name as the key, the interface as the value. Spring fills it with every implementation.' },
        { answer: 'get', accepted: [], hint: 'The plain map lookup by key. It returns null when the key is missing.' },
        { answer: 'format', accepted: [], hint: 'The one method of the NoteFormatter interface. It takes the title and the raw content.' },
      ],
      explanation: {
        whatItIs:
          'The strategy pattern puts each variant of a behavior behind one interface. When you inject a Map<String, Interface>, Spring fills it with every bean of that type, keyed by bean name, so @Component("PLAIN") becomes the key "PLAIN".',
        goal:
          'Add a new note format by adding one @Component class, without touching NoteService or growing an if/else chain.',
        bankingExample:
          'POST /notes?format=MARKDOWN with the title "Weekend" saves "# Weekend" above the content, ?format=PLAIN saves the content trimmed, and an unknown format is refused. An HTML format later is one new @Component("HTML") class.',
      },
    },
    {
      conceptId: 'code-hard-pool-virtual-threads',
      title: 'Virtual threads and the connection pool',
      task: 'Fill in the blanks so requests run on virtual threads and the database pool size is set explicitly.',
      source: '08-senior/02-performance-pools-virtual-threads.md',
      language: 'yaml',
      code: `spring:
  threads:
    virtual:
      [[1]]: true
  datasource:
    hikari:
      [[2]]: 10
      connection-timeout: 30000
  jpa:
    open-in-view: false`,
      blanks: [
        { answer: 'enabled', accepted: [], hint: 'The on/off switch under spring.threads.virtual.' },
        { answer: 'maximum-pool-size', accepted: [], hint: 'The HikariCP setting for how many database connections can be open at once.' },
      ],
      explanation: {
        whatItIs:
          'Virtual threads are very cheap Java threads, so the app can handle many waiting requests. HikariCP is the database connection pool: a fixed set of open connections that requests borrow and return.',
        goal:
          'Thousands of virtual threads can still only use as many connections as the pool has. The pool size is the real limit on database work, so it is set on purpose, and open-in-view is off so connections are returned quickly.',
        bankingExample:
          'When 500 GET /notes requests arrive 50 at a time, each gets a virtual thread, but only 10 use the database at once; the rest wait up to 30 seconds for a free connection, and hikaricp.connections.pending shows how many are waiting.',
      },
    },
    {
      conceptId: 'code-hard-db-locking',
      title: 'Pessimistic and optimistic locking',
      task: 'Fill in the blanks so the like flow locks the note row for update, and the entity has a version as a safety net.',
      source: '08-senior/03-concurrency-and-consistency.md',
      language: 'java',
      code: `public interface NoteRepository extends JpaRepository<Note, Long> {
    [[1]](LockModeType.[[2]])                  // adds FOR UPDATE to the SELECT
    @Query("select n from Note n where n.id = :id")
    Optional<Note> findByIdForUpdate(@Param("id") Long id);
}

// In the Note entity, next to likes:
[[3]]
private Long version;`,
      blanks: [
        { answer: '@Lock', accepted: [], hint: 'The Spring Data JPA annotation that sets the lock mode for a query method.' },
        { answer: 'PESSIMISTIC_WRITE', accepted: [], hint: 'The lock mode that becomes SELECT ... FOR UPDATE: other writers wait until we commit.' },
        { answer: '@Version', accepted: [], hint: 'Marks a number Hibernate increases on every update and checks before saving.' },
      ],
      explanation: {
        whatItIs:
          'A pessimistic lock (SELECT ... FOR UPDATE) makes other transactions wait for the row. Optimistic locking takes no lock; a version column detects that someone else changed the row and fails the save.',
        goal:
          'Stop lost updates when many requests change the same note. The like flow locks the row, and @Version stays as a safety net for every other code path, such as editing the text.',
        bankingExample:
          '100 parallel likes on note 1 saved only 18 with no lock, exactly 20 (and 80 answers of 409) with @Version, and all 100 once the like flow used findByIdForUpdate.',
      },
    },
    {
      conceptId: 'code-hard-idempotency',
      title: 'An idempotent like',
      task: 'Fill in the blanks so a retried like changes nothing, the key is claimed right away, and the note row is locked.',
      source: '08-senior/03-concurrency-and-consistency.md',
      language: 'java',
      code: `@Transactional
public NoteResponse like(Long id, String idempotencyKey) {
    if (likeRequestRepository.[[1]](idempotencyKey)) {            // a retry: change nothing
        return getNote(id);
    }
    likeRequestRepository.[[2]](new LikeRequest(idempotencyKey)); // claim the key now
    Note note = noteRepository.[[3]](id).orElseThrow(() -> new NoteNotFoundException(id));
    note.like();
    return NoteResponse.from(note);
}`,
      blanks: [
        { answer: 'existsById', accepted: [], hint: 'The Spring Data method that answers true or false for a primary key, without loading the row.' },
        { answer: 'saveAndFlush', accepted: [], hint: 'Saves and sends the INSERT to the database at once, so the unique key is checked now, not at commit.' },
        { answer: 'findByIdForUpdate', accepted: [], hint: 'The repository method with @Lock(PESSIMISTIC_WRITE), so concurrent likes wait their turn.' },
      ],
      explanation: {
        whatItIs:
          'An idempotent operation gives the same result when it is repeated. The client sends an Idempotency-Key header; the server stores each key once under a unique constraint and skips the work for any repeat.',
        goal:
          'Networks fail and clients retry. A retried like must never count twice, even when the original and the retry arrive at the same instant.',
        bankingExample:
          'The app sends a like with key like-7, the response is lost, and it retries. The second call finds like-7 and returns the note unchanged; two copies sent at the same instant clash on the unique key, so the like still counts once.',
      },
    },
    {
      conceptId: 'code-hard-circuit-breaker',
      title: 'Retry and a circuit breaker with a fallback',
      task: 'Fill in the blanks so calls to notification-service are retried, stop while it keeps failing, and are skipped with a log line instead.',
      source: '08-senior/05-spring-cloud.md',
      language: 'java',
      code: `@Retry(name = "notifications", [[1]] = "skipNotification")
[[2]](name = "notifications")
public void noteCreated(NoteCreatedEvent event) {
    restClient.post().uri("/notifications").body(event).retrieve().toBodilessEntity();
}

private void skipNotification(NoteCreatedEvent event, [[3]] cause) {   // same parameters + the error
    log.warn("notification-service unavailable, skipped note {}: {}", event.noteId(), cause.toString());
}`,
      blanks: [
        { answer: 'fallbackMethod', accepted: [], hint: 'The attribute naming the method to call instead when the call still fails after the retries.' },
        { answer: '@CircuitBreaker', accepted: [], hint: 'The Resilience4j annotation that stops calling a failing service for a while.' },
        { answer: 'Throwable', accepted: [], hint: 'The most general Java error type, so the fallback catches every failure.' },
      ],
      explanation: {
        whatItIs:
          'Retry tries a failed call again a few times. A circuit breaker watches the results; when too many fail it opens and refuses calls for a while, so the fallback runs at once. Later it lets a few trial calls through.',
        goal:
          'One broken app should not slow down the others. The fallback sits on the outer @Retry, so retries still happen, and failing fast keeps saving notes quick.',
        bankingExample:
          'With notification-service stopped, the first note took about 1.1 s (three attempts), the second about 0.5 s, and then the breaker opened after 4 of 4 failures: saves took about 10 ms and /actuator/circuitbreakers showed "state":"OPEN".',
      },
    },
    {
      conceptId: 'code-hard-outbox',
      title: 'Saving an event in the outbox',
      task: 'Fill in the blanks so the event is stored in the same transaction as the note, keyed by the note id.',
      source: '08-senior/06-messaging-event-driven.md',
      language: 'java',
      code: `// inside NoteService.createNote(...), which is @Transactional
Note saved = noteRepository.save(new Note(title, content));
outboxEventRepository.[[1]](OutboxEvent.of("note-created", [[2]],
        new NoteCreatedEvent(saved.getId(), saved.getTitle())));    // commits with the note, or not at all
return NoteResponse.from(saved);`,
      blanks: [
        { answer: 'save', accepted: [], hint: 'The ordinary repository call that inserts the row in the current transaction.' },
        { answer: 'saved.getId().toString()', accepted: ['String.valueOf(saved.getId())'], hint: 'The message key: the new note\'s id turned into text, so its events stay in order.' },
      ],
      explanation: {
        whatItIs:
          'The transactional outbox pattern saves an event as a row in an outbox table, in the same database transaction as the business change. A separate scheduled job later sends those rows to Kafka.',
        goal:
          'Avoid "saved but never announced" and "announced but rolled back". The note and its event are committed together or not at all, and Kafka being down only delays the message.',
        bankingExample:
          'Creating note 12 saves the note and one OutboxEvent for note-created with key "12". If Kafka is down, the row waits; the scheduled job sends it once Kafka is back and marks it sent.',
      },
    },
    {
      conceptId: 'code-hard-kafka-idempotent-consumer',
      title: 'An idempotent Kafka listener',
      task: 'Fill in the blanks so the listener reads note events, skips duplicates, and remembers each note it handled.',
      source: '08-senior/06-messaging-event-driven.md',
      language: 'java',
      code: `[[1]](topics = "note-created", groupId = "notification-service")
@Transactional
public void onNoteCreated(NoteCreatedEvent event) {
    if (notifiedNoteRepository.[[2]](event.noteId())) {
        log.info("Skipping duplicate event for note {}", event.noteId());
        return;
    }
    notifier.notifyFollowers(event);
    notifiedNoteRepository.[[3]](new NotifiedNote(event.noteId()));
}`,
      blanks: [
        { answer: '@KafkaListener', accepted: [], hint: 'The Spring for Apache Kafka annotation that subscribes a method to a topic.' },
        { answer: 'existsById', accepted: [], hint: 'The Spring Data method that answers true or false for a primary key, without loading the row.' },
        { answer: 'save', accepted: [], hint: 'Record the note id so the next copy of this message is skipped.' },
      ],
      explanation: {
        whatItIs:
          'Kafka delivers each message at least once, so the same event can arrive twice. An idempotent consumer stores what it has handled under a unique key and ignores repeats.',
        goal:
          'Make duplicates harmless. Followers must not hear about the same note twice just because Kafka redelivered a message after a restart.',
        bankingExample:
          'The event for note 12 is delivered, followers are notified, and a NotifiedNote row for 12 is saved. After a crash Kafka redelivers it; the listener logs "Skipping duplicate event for note 12" and notifies nobody.',
      },
    },
    {
      conceptId: 'code-hard-observability-config',
      title: 'Tracing settings for HTTP and Kafka',
      task: 'Fill in the blanks so every trace is kept while learning, and Kafka messages carry the trace id to the next app.',
      source: '08-senior/07-observability.md',
      language: 'yaml',
      code: `management:
  tracing:
    sampling:
      [[1]]: 1.0      # keep every trace while learning
spring:
  kafka:
    template:
      [[2]]: true     # add traceparent to each message`,
      blanks: [
        { answer: 'probability', accepted: [], hint: 'The share of requests whose trace is kept, from 0.0 to 1.0.' },
        { answer: 'observation-enabled', accepted: [], hint: 'The switch that makes KafkaTemplate record a span and pass the trace on in message headers.' },
      ],
      explanation: {
        whatItIs:
          'Observability is metrics (numbers over time), traces (the path of one request through apps) and logs. Micrometer Tracing records spans and passes the trace id on in the traceparent header, over HTTP and, with observation on, over Kafka.',
        goal:
          'Follow one request through every app, even across a message broker, while keeping the cost of stored traces under control in production.',
        bankingExample:
          'One curl to POST /api/notes leaves the same trace id in the logs of api-gateway, note-service and notification-service, because note-service\'s KafkaTemplate adds traceparent to the note-created message.',
      },
    },
    {
      conceptId: 'code-hard-argument-captor',
      title: 'Checking what was saved with a captor',
      task: 'Fill in the blanks so the test catches the saved Transaction and checks its fields.',
      source: '09-testing/10-mockito-deeper.md',
      language: 'java',
      code: `@ExtendWith(MockitoExtension.class)
class AccountServiceTest {

    @Mock AccountRepository accountRepository;
    @Mock TransactionRepository transactionRepository;
    [[1]] ArgumentCaptor<Transaction> savedTransaction;

    // fixed clock at 2026-03-01T10:00:00Z; setUp() builds accountService and ACC-1001 with 100.00

    @Test
    void depositSavesARowWithTheRightDetails() {
        // Arrange
        when(accountRepository.findById(1L)).thenReturn(Optional.of(account));

        // Act
        accountService.deposit(1L, new BigDecimal("50.00"));

        // Assert
        verify(transactionRepository).save(savedTransaction.[[2]]());
        Transaction row = savedTransaction.[[3]]();
        assertThat(row.getType()).isEqualTo(TransactionType.DEPOSIT);
        assertThat(row.getBalanceAfter()).isEqualByComparingTo("150.00");
        assertThat(row.getCreatedAt()).isEqualTo(Instant.parse("2026-03-01T10:00:00Z"));
    }
}`,
      blanks: [
        { answer: '@Captor', accepted: [], hint: 'The annotation that makes MockitoExtension prepare an ArgumentCaptor field, like it does for mocks.' },
        { answer: 'capture', accepted: [], hint: 'Used inside verify as the argument: it records whatever value was passed.' },
        { answer: 'getValue', accepted: [], hint: 'Returns the last value the captor recorded.' },
      ],
      explanation: {
        whatItIs:
          'An ArgumentCaptor catches the object passed to a mock, so the test can look inside it. verify tells you that save was called; the captor tells you what was saved.',
        goal:
          'Catch bugs that a plain verify(...).save(any()) misses: the wrong type, the old balance, or the real clock instead of the fixed one. These all show up on a customer\'s statement.',
        bankingExample:
          'After a 50.00 deposit into ACC-1001 with 100.00, the captured row must be a DEPOSIT with balanceAfter 150.00 and createdAt 2026-03-01T10:00:00Z.',
      },
    },
  ],
};
