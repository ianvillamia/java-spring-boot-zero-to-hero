// Source for code/medium.json. Edit here, then run: npm run code
// Each snippet is code from the course's banking app with 1 to 3 blanks,
// marked [[1]], [[2]], [[3]] in the code. For each blank: the answer, other
// accepted answers, and a hint. Every filled-in line must appear in the lesson.
export default {
  level: 'medium',
  title: 'Medium',
  parts: ['05-data', '06-mid-level', '07-java-concurrency', '09-testing'],
  snippets: [
    {
      conceptId: 'code-med-entity-relationship',
      title: 'Mapping a note to its notebook',
      task: 'Fill in the blanks so each Note points to one Notebook, stored in the notebook_id column.',
      source: '05-data/02-jpa-hibernate-entities-relationships.md',
      language: 'java',
      code: `@Entity
public class Note {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 100)
    private String title;

    [[1]]                                            // many notes, one notebook
    @JoinColumn(name = "[[2]]", nullable = false)
    private Notebook notebook;
    // ... content, createdAt, the constructor and getters ...
}`,
      blanks: [
        { answer: '@ManyToOne', accepted: [], hint: 'The relationship annotation for "many notes belong to one notebook". This side holds the foreign key.' },
        { answer: 'notebook_id', accepted: [], hint: 'The foreign key column in the note table, the one the hand-written SQL created.' },
      ],
      explanation: {
        whatItIs:
          'An entity is a Java class that JPA maps to a table. @ManyToOne with @JoinColumn says the note table has a notebook_id column that points to a row in the notebook table.',
        goal:
          'Let Hibernate write the SQL while the database keeps its rules. This field is the owning side: Hibernate fills notebook_id from it, and only from it.',
        bankingExample:
          'Saving new Note("Groceries", "Milk, eggs", personal) sends insert into note (content,created_at,notebook_id,title,id), with notebook_id set to the id of the Personal notebook.',
      },
    },
    {
      conceptId: 'code-med-dirty-checking',
      title: 'Dirty checking in a rename',
      task: 'Fill in the blanks so the rename loads the notebook and changes it, with no save() call.',
      source: '05-data/03-transactions.md',
      language: 'java',
      code: `@Transactional
public NotebookResponse renameNotebook(Long id, String name) {
    Notebook notebook = notebookRepository.[[1]](id)
            .orElseThrow(() -> new NotebookNotFoundException(id));
    notebook.[[2]](name.trim());          // just change the object: no save() call
    return NotebookResponse.from(notebook);
}`,
      blanks: [
        { answer: 'findById', accepted: [], hint: 'The Spring Data method that loads one row by its primary key and returns an Optional.' },
        { answer: 'rename', accepted: [], hint: 'The Notebook method that changes its name. No repository call is needed after it.' },
      ],
      explanation: {
        whatItIs:
          'Dirty checking means Hibernate keeps a copy of each loaded entity. Just before commit it compares, finds what changed, and writes the UPDATE itself. New objects are not tracked until you call save().',
        goal:
          'Write business code that just changes objects, and let the transaction save the changes. It only works inside a transaction: without one, the change is lost.',
        bankingExample:
          'PUT /notebooks/2 with {"name": "Travel"} loads Trip, renames it in memory, and returns. At commit Hibernate sends update notebook set name=? where id=? on its own.',
      },
    },
    {
      conceptId: 'code-med-transactional-transfer',
      title: 'All the new notes, or none',
      task: 'Fill in the blanks so adding several notes runs in one transaction, and a taken title rolls every one of them back.',
      source: '05-data/03-transactions.md',
      language: 'java',
      code: `[[1]]
public NotebookResponse addNotes(Long notebookId, List<String> titles) {
    Notebook notebook = notebookRepository.findById(notebookId)
            .orElseThrow(() -> new NotebookNotFoundException(notebookId));
    for (String title : titles) {
        if (noteRepository.existsByTitleIgnoreCase(title)) {
            throw new [[2]](title);   // leaves the method: rollback
        }
        noteRepository.[[3]](new Note(title, null, notebook));
    }
    return NotebookResponse.from(notebook);
}`,
      blanks: [
        { answer: '@Transactional', accepted: [], hint: 'Makes every database change in this method commit together, or roll back together.' },
        { answer: 'DuplicateNoteTitleException', accepted: [], hint: 'The runtime exception from lesson 3.8 for a title that is already taken. It becomes a 409.' },
        { answer: 'save', accepted: [], hint: 'A brand-new entity must be handed to its repository once, so Hibernate inserts it.' },
      ],
      explanation: {
        whatItIs:
          'A transaction groups several database changes into one unit: all of them are saved (commit) or none are (rollback). @Transactional asks Spring to start one before the method and finish it after.',
        goal:
          'A request never leaves half its rows behind. A RuntimeException that leaves the method rolls back every insert made before it; catching it inside the method would commit them instead.',
        bankingExample:
          'Adding Flights, Hotel and the taken Groceries to Trip answers 409, and GET /notebooks shows Trip with no notes. Without the annotation, Flights and Hotel would already be saved.',
      },
    },
    {
      conceptId: 'code-med-n-plus-one-fix',
      title: 'Fixing N+1 queries',
      task: 'Fill in the blanks so the notebooks and their notes load in one query, with JPQL or with an entity graph.',
      source: '05-data/04-n-plus-one-lazy-eager.md',
      language: 'java',
      code: `public interface NotebookRepository extends JpaRepository<Notebook, Long> {

    @Query("select nb from Notebook nb left join [[1]] nb.notes")
    List<Notebook> findAllWithNotes();

    // the same single query, without JPQL:
    @Override
    [[2]](attributePaths = "notes")
    List<Notebook> findAll();
}`,
      blanks: [
        { answer: 'fetch', accepted: [], hint: 'The word after join that fills each notes list from the same query instead of one query per notebook.' },
        { answer: '@EntityGraph', accepted: [], hint: 'A Spring Data annotation that names the relationships to load together with the entity, for one method.' },
      ],
      explanation: {
        whatItIs:
          'The N+1 problem is 1 query for a list plus 1 more query for each item when a lazy relationship is read in a loop. A fetch join or an entity graph loads the related rows in the same query.',
        goal:
          'Keep list pages fast as data grows. With 500 notebooks, the loop version sends 501 queries; the fixed version sends 1.',
        bankingExample:
          'GET /notebooks with three notebooks sent 1 + 3 selects. With findAllWithNotes() it sends one select ... from notebook left join note, and the JSON is the same.',
      },
    },
    {
      conceptId: 'code-med-flyway-migration',
      title: 'Flyway migrations',
      task: 'Fill in the blanks in V1 and V2 so every note must belong to a real notebook, and the notes that already exist get a value for the new column.',
      source: '05-data/05-flyway-migrations.md',
      language: 'sql',
      code: `CREATE TABLE note (
    id           BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    title        VARCHAR(100) NOT NULL,
    content      VARCHAR(2000),
    created_at   TIMESTAMP WITH TIME ZONE NOT NULL,
    notebook_id  BIGINT NOT NULL [[1]] notebook (id)
);

ALTER TABLE note ADD COLUMN pinned BOOLEAN [[2]] FALSE NOT NULL;`,
      blanks: [
        { answer: 'REFERENCES', accepted: [], hint: 'Makes notebook_id a foreign key: it must match an id in the notebook table.' },
        { answer: 'DEFAULT', accepted: [], hint: 'Gives every existing row a value for the new column, so NOT NULL can hold.' },
      ],
      explanation: {
        whatItIs:
          'Flyway runs numbered SQL files (V1__, V2__, ...) once each, in order, and records them in flyway_schema_history. The SQL creates the tables and the rules the database itself enforces.',
        goal:
          'Every database gets the same schema in the same steps, and existing rows survive each change. Applied files are never edited; a change goes in a new file.',
        bankingExample:
          'V1__create_notebook_and_note.sql creates the note table. V2__add_pinned_to_note.sql adds pinned to a table that already holds Groceries, which gets pinned = false instead of failing like ddl-auto: update did.',
      },
    },
    {
      conceptId: 'code-med-aop-aspect',
      title: 'A timing aspect',
      task: 'Fill in the blanks so the aspect wraps every NoteService method and still calls the real method.',
      source: '06-mid-level/01-aop-and-proxies.md',
      language: 'java',
      code: `@Slf4j
[[1]]
@Component
public class TimingAspect {

    [[2]]("within(com.example.demo.note.NoteService)")
    public Object time(ProceedingJoinPoint call) throws Throwable {
        long start = System.currentTimeMillis();
        try {
            return call.[[3]]();
        } finally {
            log.info("{} took {} ms", call.getSignature().toShortString(), System.currentTimeMillis() - start);
        }
    }
}`,
      blanks: [
        { answer: '@Aspect', accepted: [], hint: 'Marks the class as one that holds code which wraps other methods.' },
        { answer: '@Around', accepted: [], hint: 'The advice type that runs code before and after the method, and decides when to call it.' },
        { answer: 'proceed', accepted: [], hint: 'Runs the real method behind the proxy and returns its result.' },
      ],
      explanation: {
        whatItIs:
          'AOP (aspect-oriented programming) lets you write one piece of code that runs around many methods. Spring puts a proxy in front of the bean; the proxy calls your advice, and the advice calls the real method with proceed().',
        goal:
          'Keep shared jobs like timing, logging and transactions out of the business code, so each NoteService method only does its own work.',
        bankingExample:
          'TimingAspect wraps every NoteService method. A Notes import logs "NoteService.importNotes(..) took 41 ms". The self-call to saveAll is never timed, because a call on this skips the proxy.',
      },
    },
    {
      conceptId: 'code-med-security-filter-chain',
      title: 'The security filter chain',
      task: 'Fill in the blanks so the Notes API keeps no session, only admins may delete, and users sign in with a username and password.',
      source: '06-mid-level/02-spring-security-basics.md',
      language: 'java',
      code: `@Configuration
public class SecurityConfig {

    @Bean
    SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
        http
            .csrf(csrf -> csrf.disable())
            .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.[[1]]))
            .authorizeHttpRequests(auth -> auth
                .requestMatchers(HttpMethod.[[2]], "/notes/**").hasRole("ADMIN")
                .requestMatchers("/notes/**").hasRole("USER")
                .anyRequest().authenticated())
            .[[3]](Customizer.withDefaults());
        return http.build();
    }
}`,
      blanks: [
        { answer: 'STATELESS', accepted: [], hint: 'No HTTP session is kept: every request brings its own username and password.' },
        { answer: 'DELETE', accepted: [], hint: 'The HTTP method that removes a note, which only admins may use.' },
        { answer: 'httpBasic', accepted: [], hint: 'Turns on sign-in with a username and password sent in the Authorization header.' },
      ],
      explanation: {
        whatItIs:
          'A SecurityFilterChain bean is the list of rules every request passes through before NoteController. Rules are checked top to bottom, and the first match wins.',
        goal:
          'Decide in one place who may call what: any signed-in user may read and write notes, only an admin may delete one, and no session is kept, so CSRF protection can be off for this API.',
        bankingExample:
          'A stranger calling GET /notes gets 401. Ana, with role USER, creates a note and gets 201, but gets 403 on DELETE /notes/1. The admin deletes it and gets 204.',
      },
    },
    {
      conceptId: 'code-med-caching',
      title: 'Caching a note',
      task: 'Fill in the blanks so reading a note is cached and renaming it removes the old copy.',
      source: '06-mid-level/05-caching.md',
      language: 'java',
      code: `[[1]]("notes")
@Transactional(readOnly = true)
public NoteResponse getNote(Long id) {
    Note note = noteRepository.findById(id)
            .orElseThrow(() -> new NoteNotFoundException(id));
    return NoteResponse.from(note);
}

[[2]](cacheNames = "notes", key = [[3]])
@Transactional
public NoteResponse updateNote(Long id, UpdateNoteRequest request) {
    Note note = noteRepository.findById(id)
            .orElseThrow(() -> new NoteNotFoundException(id));
    note.update(request.title().trim(), request.content());
    return NoteResponse.from(note);
}`,
      blanks: [
        { answer: '@Cacheable', accepted: [], hint: 'Returns the stored result when the same key was asked before; runs the method only on a miss.' },
        { answer: '@CacheEvict', accepted: [], hint: 'Removes an entry from the cache so the next read loads fresh data.' },
        { answer: '"#id"', accepted: [], hint: 'A SpEL expression in quotes pointing at the method parameter, the same key used for reading.' },
      ],
      explanation: {
        whatItIs:
          'Spring caching stores a method result under a key. @Cacheable reads from the cache first, and @CacheEvict removes an entry when the data changes. Both work through the proxy.',
        goal:
          'Avoid repeating the same database read for a note that changes rarely, while never showing an old title after an update.',
        bankingExample:
          'The first GET /notes/1 runs one SELECT and stores note 1. The second skips the database. PUT /notes/1 evicts key 1, so the next read shows "Weekend groceries" instead of the stale "Groceries".',
      },
    },
    {
      conceptId: 'code-med-async-notification',
      title: 'A notification off the request thread',
      task: 'Fill in the blanks so the new-note notification runs on another thread and POST /notes returns at once.',
      source: '06-mid-level/06-async-and-scheduling.md',
      language: 'java',
      code: `@Configuration
[[1]]
public class AsyncConfig {
}

@Slf4j
@Service
public class NotificationService {

    [[2]]
    public void noteCreated(Long noteId) {
        try {
            Thread.sleep(3000);
            log.info("Sent the new-note notification for note {}", noteId);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        } catch (RuntimeException e) {
            log.error("Could not send the notification for note {}", noteId, e);
        }
    }
}`,
      blanks: [
        { answer: '@EnableAsync', accepted: [], hint: 'Goes once on a configuration class; without it the method annotation is silently ignored.' },
        { answer: '@Async', accepted: [], hint: 'Runs the method on a pool thread, so the caller does not wait for it.' },
      ],
      explanation: {
        whatItIs:
          'With @EnableAsync on, an @Async method is called through a proxy that hands the call to a thread pool and returns at once. The real method runs later on a thread like task-1.',
        goal:
          'Users should not wait for slow side jobs, and a failing notification service must never stop a note from being saved. Errors are caught and logged inside, because the caller never sees them.',
        bankingExample:
          'Before @Async, POST /notes took about 3 seconds while the notification was sent. After it, POST /notes answers 201 in 0.08 seconds, and "Sent the new-note notification for note 1" appears on task-1.',
      },
    },
    {
      conceptId: 'code-med-web-mvc-test',
      title: 'A web layer test',
      task: 'Fill in the blanks so the test starts only the web layer, fakes NoteService, and expects 201 for a new note.',
      source: '06-mid-level/03-testing.md',
      language: 'java',
      code: `[[1]](NoteController.class)
@Import(SecurityConfig.class)
class NoteControllerTest {

    @Autowired MockMvc mockMvc;
    [[2]] NoteService noteService;

    @Test
    @WithMockUser(roles = "USER")
    void createsANoteWith201() throws Exception {
        when(noteService.createNote(any(CreateNoteRequest.class)))
                .thenReturn(new NoteResponse(1L, "Groceries", "Milk", Instant.parse("2026-12-22T09:00:00Z")));

        mockMvc.perform(post("/notes").contentType(MediaType.APPLICATION_JSON)
                        .content("{\\"title\\": \\"Groceries\\", \\"content\\": \\"Milk\\"}"))
                .andExpect(status().[[3]]())
                .andExpect(jsonPath("$.title").value("Groceries"));
    }
}`,
      blanks: [
        { answer: '@WebMvcTest', accepted: [], hint: 'A test slice that starts only the web layer: the named controller, JSON, validation and the security filters.' },
        { answer: '@MockitoBean', accepted: [], hint: 'Creates a Mockito fake and puts it into the Spring test context in place of the real bean.' },
        { answer: 'isCreated', accepted: [], hint: 'The status matcher for 201, the answer to a successful POST that made a new note.' },
      ],
      explanation: {
        whatItIs:
          'A slice test starts only one layer of the app. @WebMvcTest loads NoteController and the web machinery, MockMvc sends requests without a real server, and @MockitoBean fakes NoteService.',
        goal:
          'Check what a client would see, like status codes, JSON and security rules, in seconds and without a database. @Import(SecurityConfig.class) brings in the rules from lesson 6.2.',
        bankingExample:
          'When someone removed @ResponseStatus(HttpStatus.CREATED) from NoteController.createNote, this test failed with "Status expected:<201> but was:<200>". Putting it back turned it green.',
      },
    },
    {
      conceptId: 'code-med-reentrant-lock',
      title: 'Using a ReentrantLock',
      task: 'Fill in the blanks so only one thread at a time can withdraw, and the lock is always released.',
      source: '07-java-concurrency/04-synchronized-and-locks.md',
      language: 'java',
      code: `private final ReentrantLock lock = [[1]];

public void withdraw(BigDecimal amount) {
    [[2]]
    try {
        // check and subtract
    } [[3]] {
        lock.unlock();
    }
}`,
      blanks: [
        { answer: 'new ReentrantLock()', accepted: [], hint: 'Create the lock object with its no-argument constructor.' },
        { answer: 'lock.lock();', accepted: [], hint: 'Take the lock before the check-then-subtract. Other threads wait here.' },
        { answer: 'finally', accepted: [], hint: 'The block that always runs, even when the code above throws an exception.' },
      ],
      explanation: {
        whatItIs:
          'A ReentrantLock is a lock object: lock() waits until no other thread holds it, and unlock() lets the next thread in. Unlike synchronized, you must release it yourself.',
        goal:
          'Make "check the balance, then subtract" one step for other threads, so two withdrawals cannot both pass the check. Unlocking in finally means an exception never leaves the lock held forever.',
        bankingExample:
          'Two withdrawals of 80.00 hit ACC-1001 (balance 100.00) at the same moment. With the lock, the first succeeds, the second sees 20.00 and is refused, instead of both passing and leaving -60.00.',
      },
    },
    {
      conceptId: 'code-med-atomic-counter',
      title: 'An atomic counter',
      task: 'Fill in the blanks so every new account gets a unique number, even under many threads.',
      source: '07-java-concurrency/06-atomic-classes.md',
      language: 'java',
      code: `package com.example.bank.account;

import org.springframework.stereotype.Component;
import java.util.concurrent.atomic.AtomicLong;

@Component
class AccountNumberGenerator {

    private final [[1]] next = new AtomicLong(1000);

    String nextNumber() {
        return "ACC-" + next.[[2]]();
    }
}`,
      blanks: [
        { answer: 'AtomicLong', accepted: [], hint: 'The lock-free counter class from java.util.concurrent.atomic that holds a long value.' },
        { answer: 'incrementAndGet', accepted: [], hint: 'Adds 1 and returns the new value in one atomic step (not the old value).' },
      ],
      explanation: {
        whatItIs:
          'Atomic classes like AtomicLong update a value in one step that no other thread can interrupt, using a CPU instruction called compare-and-set (CAS) instead of a lock.',
        goal:
          'A shared counter in a singleton bean must never give two threads the same value. next++ on a plain long can do exactly that.',
        bankingExample:
          'Two customers open accounts at the same moment. One gets ACC-1001 and the other ACC-1002. With a plain long both could get ACC-1001 and the second insert would fail on the unique account number.',
      },
    },
    {
      conceptId: 'code-med-executor-shutdown',
      title: 'A thread pool for statements',
      task: 'Fill in the blanks so statements are built by 4 threads and the pool is shut down properly.',
      source: '07-java-concurrency/09-executorservice-and-thread-pools.md',
      language: 'java',
      code: `public void buildAllStatements(List<Long> accountIds) throws InterruptedException {
    ExecutorService pool = Executors.[[1]](4);

    for (Long accountId : accountIds) {
        pool.execute(() -> {
            try {
                buildStatement(accountId);
            } catch (RuntimeException ex) {
                log.error("Statement failed for account {}", accountId, ex);   // don't lose it
            }
        });
    }

    pool.[[2]]();
    if (!pool.[[3]](30, TimeUnit.MINUTES)) {
        pool.shutdownNow();                                // interrupt anything still running
    }
}`,
      blanks: [
        { answer: 'newFixedThreadPool', accepted: [], hint: 'The Executors factory for a pool with a set number of threads.' },
        { answer: 'shutdown', accepted: [], hint: 'Stops the pool taking new tasks but lets the queued ones finish.' },
        { answer: 'awaitTermination', accepted: [], hint: 'Waits up to the given time for all tasks to end, and returns false if time ran out.' },
      ],
      explanation: {
        whatItIs:
          'An ExecutorService is a pool of reusable threads with a queue of tasks. execute() adds a task; shutdown(), awaitTermination() and shutdownNow() close the pool in an orderly way.',
        goal:
          'Run many independent jobs in parallel with a fixed number of threads, catch errors inside each task so none are lost, and never leave threads running after the work is done.',
        bankingExample:
          'On the 1st of the month, 10,000 statements are built by 4 threads. One account with broken data logs an error and the other 9,999 statements still finish.',
      },
    },
    {
      conceptId: 'code-med-edge-case-tests',
      title: 'Testing the limit boundary',
      task: 'Fill in the blanks so the test proves that one cent above the limit is refused with a clear message.',
      source: '09-testing/05-edge-cases-and-exceptions.md',
      language: 'java',
      code: `@Test
void transferOfExactlyTheLimitIsAllowed() {
    // Arrange
    from.deposit(new BigDecimal("10000.00"));
    when(accountRepository.findById(1L)).thenReturn(Optional.of(from));
    when(accountRepository.findById(2L)).thenReturn(Optional.of(to));

    // Act
    transferService.transfer(new TransferRequest(1L, 2L, new BigDecimal("10000.00")));

    // Assert
    assertThat(to.getBalance()).isEqualByComparingTo("10000.00");
}

@Test
void transferOneCentAboveTheLimitIsRefused() {
    // Arrange
    TransferRequest request = new TransferRequest(1L, 2L, new BigDecimal([[1]]));

    // Act + Assert
    [[2]](() -> transferService.transfer(request))
            .isInstanceOf(IllegalArgumentException.class)
            .[[3]]("limit");
}`,
      blanks: [
        { answer: '"10000.01"', accepted: [], hint: 'The smallest amount just over the 10000.00 limit, written as a String in quotes.' },
        { answer: 'assertThatThrownBy', accepted: [], hint: 'The AssertJ method that runs a lambda and checks the exception it throws.' },
        { answer: 'hasMessageContaining', accepted: [], hint: 'Checks that the error message includes a piece of text, not the whole message.' },
      ],
      explanation: {
        whatItIs:
          'Edge cases are the values right at a boundary: exactly the limit, one cent above, zero, empty. assertThatThrownBy checks that the code fails in the expected way.',
        goal:
          'Most bugs live at boundaries, like > written where >= was meant. Testing both sides of the limit pins the rule down exactly.',
        bankingExample:
          'The transfer limit is 10000.00. A transfer of exactly 10000.00 goes through; 10000.01 is refused with an IllegalArgumentException whose message mentions the limit.',
      },
    },
    {
      conceptId: 'code-med-mockito-stub-verify',
      title: 'Stubbing and verifying with Mockito',
      task: 'Fill in the blanks so the repository is a mock, it returns the account, and the test checks that one history row was saved.',
      source: '09-testing/09-mockito-in-practice.md',
      language: 'java',
      code: `@ExtendWith(MockitoExtension.class)
class AccountServiceTest {

    [[1]] AccountRepository accountRepository;
    @Mock TransactionRepository transactionRepository;

    private final Clock clock = Clock.fixed(Instant.parse("2026-03-01T10:00:00Z"), ZoneOffset.UTC);
    private AccountService accountService;
    private Account account;

    // setUp() builds accountService with both mocks and ACC-1001 holding 100.00

    @Test
    void depositAddsToBalanceAndSavesOneHistoryRow() {
        // Arrange
        [[2]](accountRepository.findById(1L)).thenReturn(Optional.of(account));

        // Act
        AccountResponse response = accountService.deposit(1L, new BigDecimal("50.00"));

        // Assert
        assertThat(response.balance()).isEqualByComparingTo("150.00");
        [[3]](transactionRepository, times(1)).save(any(Transaction.class));
    }
}`,
      blanks: [
        { answer: '@Mock', accepted: [], hint: 'The annotation that makes MockitoExtension create a fake for this field.' },
        { answer: 'when', accepted: [], hint: 'Starts stubbing: tells the fake what to return for this exact call.' },
        { answer: 'verify', accepted: [], hint: 'Checks afterwards that the fake received a call, here exactly once.' },
      ],
      explanation: {
        whatItIs:
          'Mockito makes fake objects (mocks). Stubbing with when(...).thenReturn(...) controls what a mock returns; verify(...) checks which calls it received.',
        goal:
          'Test AccountService on its own, in milliseconds, without a database. Stub the calls that read data and verify the calls that change something.',
        bankingExample:
          'The mock repository returns ACC-1001 with 100.00. After deposit(1L, 50.00) the response shows 150.00, and verify proves exactly one Transaction row was saved.',
      },
    },
  ],
};
