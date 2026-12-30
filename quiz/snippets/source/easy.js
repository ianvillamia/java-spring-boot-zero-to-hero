// Source for code/easy.json. Edit here, then run: npm run code
// Each snippet is code from the course's banking app with 1 to 3 blanks,
// marked [[1]], [[2]], [[3]] in the code. For each blank: the answer, other
// accepted answers, and a hint. Every filled-in line must appear in the lesson.
export default {
  level: 'easy',
  title: 'Easy',
  parts: ['01-history-and-why', '02-spring-core', '03-fundamentals', '04-common-libraries', '10-common-annotations'],
  snippets: [
    {
      conceptId: 'code-easy-pojo-fake-test',
      title: 'Testing a plain class with a fake',
      task: 'Fill in the blanks so the deposit is tested with an in-memory fake, without Spring or a server.',
      source: '01-history-and-why/02-spring-arrives-2003.md',
      language: 'java',
      code: `@Test
void depositAddsMoneyToBalance() {
    InMemoryAccountRepository repository = [[1]];
    Account account = new Account(1L, "ACC-1001", new BigDecimal("100.00"));
    repository.save(account);

    AccountService accountService = [[2]];

    accountService.deposit(1L, new BigDecimal("50.00"));

    [[3]](new BigDecimal("150.00"), repository.findById(1L).getBalance());
}`,
      blanks: [
        { answer: 'new InMemoryAccountRepository()', accepted: [], hint: 'Create the fake repository yourself with the new keyword. It keeps accounts in a HashMap.' },
        { answer: 'new AccountService(repository)', accepted: [], hint: 'Build the service yourself and hand the fake to its constructor.' },
        { answer: 'assertEquals', accepted: ['Assertions.assertEquals'], hint: 'The classic JUnit check that two values are the same: expected first, actual second.' },
      ],
      explanation: {
        whatItIs:
          'AccountService is a plain Java class (a POJO) that receives its AccountRepository in the constructor. Because nothing is looked up from a server, a test can build it with new and pass in an in-memory fake.',
        goal:
          'Test business rules in milliseconds, without a database, a server or Spring. This was one of the main reasons Spring was created in 2003.',
        bankingExample:
          'The test saves ACC-1001 with 100.00 in InMemoryAccountRepository, calls deposit(1L, 50.00) on a hand-built AccountService, and checks that the balance is now 150.00.',
      },
    },
    {
      conceptId: 'code-easy-bean-method',
      title: 'A @Bean for a library class',
      task: 'Fill in the blanks so Spring creates one shared Clock bean for the whole bank.',
      source: '02-spring-core/02-beans-component-bean-configuration.md',
      language: 'java',
      code: `package com.example.bank.config;

import java.time.Clock;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

[[1]]
public class AppConfig {

    [[2]]
    public Clock clock() {
        return [[3]];
    }
}`,
      blanks: [
        { answer: '@Configuration', accepted: ['@Configuration(proxyBeanMethods = false)'], hint: 'Marks the class as a source of bean definitions (a class full of bean recipes).' },
        { answer: '@Bean', accepted: [], hint: 'Put on a method so Spring calls it once and keeps what it returns as a bean.' },
        { answer: 'Clock.systemUTC()', accepted: [], hint: 'A static factory on java.time.Clock that gives the real current time in UTC.' },
      ],
      explanation: {
        whatItIs:
          'A @Configuration class holds @Bean methods. Spring calls each @Bean method once at startup and stores the returned object as a bean. This is how you register classes you can\'t annotate yourself, like java.time.Clock.',
        goal:
          'Let library objects be injected like any other bean, and make them easy to swap. A test can pass Clock.fixed(...) instead of the real clock.',
        bankingExample:
          'AccountService and TransferService take a Clock in their constructor and call Instant.now(clock) for createdAt. In production the clock comes from AppConfig; in tests it is fixed at 2026-03-01T10:00:00Z.',
      },
    },
    {
      conceptId: 'code-easy-constructor-injection',
      title: 'Constructor injection',
      task: 'Fill in the blanks so TransferService receives its dependencies through its constructor.',
      source: '02-spring-core/03-dependency-injection.md',
      language: 'java',
      code: `@Service
public class TransferService {

    private [[1]] AccountRepository accountRepository;
    private final TransactionRepository transactionRepository;
    private final FeeCalculator feeCalculator;

    public [[2]](AccountRepository accountRepository,
                           TransactionRepository transactionRepository,
                           FeeCalculator feeCalculator) {
        [[3]]
        this.transactionRepository = transactionRepository;
        this.feeCalculator = feeCalculator;
    }
}`,
      blanks: [
        { answer: 'final', accepted: [], hint: 'The keyword that means "set once in the constructor and never changed".' },
        { answer: 'TransferService', accepted: [], hint: 'A constructor has the same name as its class.' },
        { answer: 'this.accountRepository = accountRepository;', accepted: [], hint: 'Copy the parameter into the field with the same name, like the two lines below it.' },
      ],
      explanation: {
        whatItIs:
          'Constructor injection means a class lists what it needs as constructor parameters, and Spring passes them in when it creates the bean. With one constructor, no @Autowired is needed.',
        goal:
          'Every dependency is required and set once (final), so the object is never half-built. A test can create the class with new and pass fakes, and a long constructor warns you the class does too much.',
        bankingExample:
          'TransferService gets AccountRepository, TransactionRepository and FeeCalculator in its constructor. A unit test writes new TransferService(fakeAccountRepository, fakeTransactionRepository, amount -> BigDecimal.ZERO).',
      },
    },
    {
      conceptId: 'code-easy-primary-qualifier',
      title: 'Two beans of the same type',
      task: 'Fill in the blanks so Spring knows which FeeCalculator to inject.',
      source: '02-spring-core/03-dependency-injection.md',
      language: 'java',
      code: `@Component
[[1]]
public class StandardFeeCalculator implements FeeCalculator {

    @Override
    public BigDecimal calculateFee(BigDecimal amount) {
        return amount.multiply(new BigDecimal("0.01"));
    }
}

// Where one class needs the premium calculator instead:
public TransferService(AccountRepository accountRepository,
                       TransactionRepository transactionRepository,
                       @Qualifier([[2]]) FeeCalculator feeCalculator) {
    ...
}`,
      blanks: [
        { answer: '@Primary', accepted: [], hint: 'Marks this bean as the default choice when several beans have the same type.' },
        { answer: '"premiumFeeCalculator"', accepted: [], hint: 'The bean name of PremiumFeeCalculator: the class name with a lowercase first letter, in quotes.' },
      ],
      explanation: {
        whatItIs:
          'Spring injects by type. If two beans implement FeeCalculator, startup fails because Spring can\'t choose. @Primary marks the default one, and @Qualifier("name") at the injection point picks a specific bean by name and wins over @Primary.',
        goal:
          'Keep several implementations of one interface and still get a clear, predictable choice in each place they are used.',
        bankingExample:
          'StandardFeeCalculator (1% fee) is @Primary, so most classes get it. A class that serves premium customers asks for @Qualifier("premiumFeeCalculator") and gets the calculator that charges no fee.',
      },
    },
    {
      conceptId: 'code-easy-application-yml',
      title: 'application.yml settings',
      task: 'Fill in the blanks so the bank starts in the dev profile, reads the password from the environment, and sets the transfer limit.',
      source: '02-spring-core/06-profiles-and-configuration.md',
      language: 'yaml',
      code: `spring:
  application:
    name: bank
  profiles:
    [[1]]: dev
  datasource:
    username: bank_app
    password: [[2]]

bank:
  currency: USD
  [[3]]: 10000.00
  daily-withdrawal-limit: 2000.00`,
      blanks: [
        { answer: 'default', accepted: [], hint: 'The profile used when nobody sets SPRING_PROFILES_ACTIVE.' },
        { answer: '${DB_PASSWORD}', accepted: [], hint: 'A placeholder for an environment variable, written with a dollar sign and curly braces. Never a real password, and no fallback.' },
        { answer: 'max-transfer-amount', accepted: ['maxTransferAmount'], hint: 'The kebab-case key that binds to BankProperties.maxTransferAmount().' },
      ],
      explanation: {
        whatItIs:
          'application.yml holds settings (properties). spring.profiles.default picks the profile when none is set, ${...} reads a value from an environment variable, and keys under bank: are the bank\'s own settings, bound to BankProperties.',
        goal:
          'Keep settings out of the code, keep secrets out of files, and run the same jar on a laptop and in production with different settings.',
        bankingExample:
          'On a laptop the app starts in dev. In production SPRING_PROFILES_ACTIVE=prod is set and DB_PASSWORD comes from the secret store. bank.max-transfer-amount is 10000.00 here, and prod can raise it to 25000.00 in application-prod.yml.',
      },
    },
    {
      conceptId: 'code-easy-configuration-properties',
      title: 'Typed settings with @ConfigurationProperties',
      task: 'Fill in the blanks so the bank settings bind to a record and TransferService checks the limit.',
      source: '02-spring-core/06-profiles-and-configuration.md',
      language: 'java',
      code: `@Validated
[[1]](prefix = "bank")
public record BankProperties(@NotBlank String currency,
                             @NotNull @Positive BigDecimal maxTransferAmount,
                             @NotNull @Positive BigDecimal dailyWithdrawalLimit) {
}

@Service
public class TransferService {

    // constructor receives AccountRepository and BankProperties

    public TransferResponse transfer(TransferRequest request) {
        if (request.amount().compareTo(bankProperties.[[2]]()) > 0) {
            throw new IllegalArgumentException("Amount is above the transfer limit");
        }
        // ... move the money ...
    }
}`,
      blanks: [
        { answer: '@ConfigurationProperties', accepted: [], hint: 'Binds every setting that starts with a prefix onto the fields of this record.' },
        { answer: 'maxTransferAmount', accepted: [], hint: 'A record component is read with a method of the same name. Which setting is the transfer limit?' },
      ],
      explanation: {
        whatItIs:
          '@ConfigurationProperties(prefix = "bank") binds all bank.* settings onto one record, BankProperties. With @Validated, bad or missing values stop the app at startup. The record is then injected like any bean.',
        goal:
          'One typed, immutable, checked place for related settings, instead of many @Value strings that are easy to mistype and copy around.',
        bankingExample:
          'bank.max-transfer-amount: 10000.00 becomes bankProperties.maxTransferAmount(). TransferService compares each request with it and refuses 10000.01. If the setting is missing, the app does not start.',
      },
    },
    {
      conceptId: 'code-easy-main-class',
      title: 'The main class',
      task: 'Fill in the blanks so this class starts the whole Spring Boot bank app.',
      source: '03-fundamentals/02-main-class-and-springbootapplication.md',
      language: 'java',
      code: `package com.example.bank;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

[[1]]
public class BankApplication {

    public static void main(String[] args) {
        [[2]](BankApplication.class, args);
    }
}`,
      blanks: [
        { answer: '@SpringBootApplication', accepted: [], hint: 'One annotation that combines configuration, auto-configuration and component scanning.' },
        { answer: 'SpringApplication.run', accepted: [], hint: 'A static method that creates the context, starts Tomcat and returns when the app is ready.' },
      ],
      explanation: {
        whatItIs:
          '@SpringBootApplication is @SpringBootConfiguration + @EnableAutoConfiguration + @ComponentScan. SpringApplication.run(...) loads the settings, creates the application context, scans for beans, applies auto-configuration and starts embedded Tomcat.',
        goal:
          'One small class starts everything. Because scanning starts at this class\'s package, it must sit at the top package so every feature package is found.',
        bankingExample:
          'BankApplication lives in com.example.bank, so com.example.bank.account.AccountController is found. If it were moved into com.example.bank.config, AccountController would not be found and /api/accounts would return 404.',
      },
    },
    {
      conceptId: 'code-easy-rest-controller',
      title: 'A REST controller',
      task: 'Fill in the blanks so NoteController answers JSON requests and reads the id and the body.',
      source: '03-fundamentals/03-controller-layer.md',
      language: 'java',
      code: `[[1]]
@RequestMapping("/notes")
public class NoteController {

    @GetMapping("/{id}")
    public Note getNote([[2]] Long id) {
        Note note = new Note();
        note.setTitle("Groceries");
        note.setContent("Milk");
        return note;
    }

    @PostMapping
    public ResponseEntity<Note> createNote([[3]] Note note) {
        return ResponseEntity.created(URI.create("/notes/1")).body(note);
    }
}`,
      blanks: [
        { answer: '@RestController', accepted: [], hint: 'A controller whose return values are written straight to the response as JSON.' },
        { answer: '@PathVariable', accepted: [], hint: 'Takes the {id} part of the URL and puts it into this parameter. Look at archiveNote in the lesson.' },
        { answer: '@RequestBody', accepted: [], hint: 'Turns the JSON body of the request into a Note.' },
      ],
      explanation: {
        whatItIs:
          'A controller is the thin HTTP layer. @RestController makes return values JSON, @PathVariable reads a part of the URL, and @RequestBody turns the JSON body into a Java object.',
        goal:
          'Keep HTTP details in one place: URLs, status codes and JSON. Business rules wait for the service in the next lesson.',
        bankingExample:
          'POST /notes with {"title": "Groceries"} reaches createNote(note). The controller returns the Note as JSON with status 201 and a Location header.',
      },
    },
    {
      conceptId: 'code-easy-dto-record',
      title: 'A response DTO as a record',
      task: 'Fill in the blanks so the API returns a NoteResponse built from the Note entity.',
      source: '03-fundamentals/06-dtos-vs-entities.md',
      language: 'java',
      code: `public [[1]] NoteResponse(Long id,
                           String title,
                           String content,
                           List<String> tagNames,
                           Instant createdAt) {

    public [[2]] NoteResponse from(Note note) {
        return new NoteResponse(
                note.getId(),
                note.getTitle(),
                note.getContent(),
                [[3]],
                note.getCreatedAt());
    }
}`,
      blanks: [
        { answer: 'record', accepted: [], hint: 'A short immutable data class: fields, constructor, accessors and equals in one line.' },
        { answer: 'static', accepted: [], hint: 'A factory method you call on the type itself: NoteResponse.from(note).' },
        { answer: 'note.getTags().stream().map(Tag::getName).toList()', accepted: [], hint: 'tagNames is flattened from the Tag objects: map each tag to its name.' },
      ],
      explanation: {
        whatItIs:
          'A DTO (data transfer object) is the shape of the API, separate from the entity, which is the shape of the database. Records are a good fit for DTOs. A static from(note) method maps the entity into the DTO.',
        goal:
          'Show only what the client should see, avoid lazy-loading errors and endless JSON loops, and let the database change without breaking the API.',
        bankingExample:
          'Note has a list of Tag objects and internal fields. NoteResponse sends id, title, content, tagNames and createdAt, and the service maps it while the transaction is still open.',
      },
    },
    {
      conceptId: 'code-easy-validation',
      title: 'Validating a note request',
      task: 'Fill in the blanks so a negative id and a published note with empty content are rejected with 400 before the service runs.',
      source: '03-fundamentals/07-validation.md',
      language: 'java',
      code: `@PublishedNeedsContent
public record UpdateNoteRequest(
        @NotBlank @Size(max = 100) String title,
        @Size(max = 2000) String content,
        boolean published) {
}

@PutMapping("/{id}")
public NoteResponse updateNote(@PathVariable [[1]] Long id,
                               [[2]] @RequestBody UpdateNoteRequest request) {
    return noteService.updateNote(id, request);
}`,
      blanks: [
        { answer: '@Positive', accepted: [], hint: 'A constraint that only allows numbers greater than zero.' },
        { answer: '@Valid', accepted: [], hint: 'Without this on the parameter, the constraints on the record are never checked.' },
      ],
      explanation: {
        whatItIs:
          'Constraints like @NotBlank and @Positive describe what a well-formed request looks like. @Valid on the controller parameter runs them. If any fail, Spring throws MethodArgumentNotValidException and answers 400 without calling the method.',
        goal:
          'Reject broken input at the edge, list every problem at once, and keep the service focused on business rules like "this title is taken".',
        bankingExample:
          'PUT /notes/1 with empty content and published true returns 400. NoteService.updateNote is never called, so nothing touches the database.',
      },
    },
    {
      conceptId: 'code-easy-exception-handler',
      title: 'One place for error responses',
      task: 'Fill in the blanks so business exceptions become clear 404 and 422 ProblemDetail responses.',
      source: '03-fundamentals/08-error-handling.md',
      language: 'java',
      code: `[[1]]
public class GlobalExceptionHandler {

    [[2]](NoteNotFoundException.class)
    public ProblemDetail handleNotFound(NoteNotFoundException ex) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, ex.getMessage());
        problem.setTitle("Not found");
        return problem;
    }

    @ExceptionHandler(NoteAlreadyArchivedException.class)
    public ProblemDetail handleArchived(NoteAlreadyArchivedException ex) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatusCode.valueOf([[3]]), ex.getMessage());
        problem.setTitle("Note archived");
        return problem;
    }
}`,
      blanks: [
        { answer: '@RestControllerAdvice', accepted: [], hint: 'Makes this class apply to every controller, and writes the return values as JSON.' },
        { answer: '@ExceptionHandler', accepted: [], hint: 'The same annotation used on the second method, here with one exception class.' },
        { answer: '422', accepted: [], hint: 'The status code for "Unprocessable Content": valid request, but the rules refuse it.' },
      ],
      explanation: {
        whatItIs:
          'A @RestControllerAdvice class collects @ExceptionHandler methods for all controllers. Each one turns an exception into a ProblemDetail (the RFC 9457 error format) with the right status code.',
        goal:
          'Services just throw plain business exceptions, and every error the client sees has the same clear shape and the right status: 404 for not found, 422 for a refused rule.',
        bankingExample:
          'Pinning an archived note throws NoteAlreadyArchivedException. The handler answers 422 with title "Note archived". Asking for note 99 answers 404 "Note 99 was not found".',
      },
    },
    {
      conceptId: 'code-easy-lombok-note-service',
      title: 'Lombok on NoteService and Note',
      task: 'Fill in the blanks so Lombok writes the NoteService constructor and the service creates the Note with a builder.',
      source: '04-common-libraries/01-lombok.md',
      language: 'java',
      code: `@Service
[[1]]
public class NoteService {

    private final NoteRepository noteRepository;
    private final NoteTitleNormalizer titleNormalizer;

    @Transactional
    public NoteResponse createNote(CreateNoteRequest request) {
        String title = titleNormalizer.normalize(request.title());
        if (noteRepository.existsByTitleIgnoreCase(title)) {
            throw new DuplicateNoteTitleException(title);
        }
        Note note = Note.[[2]]()
                .title(title)
                .content(request.content())
                .[[3]]();
        Note saved = noteRepository.save(note);
        return NoteResponse.from(saved);
    }
}`,
      blanks: [
        { answer: '@RequiredArgsConstructor', accepted: [], hint: 'Lombok writes a constructor with one parameter per final field, and Spring injects through it.' },
        { answer: 'builder', accepted: [], hint: 'The static method that starts a name-each-value way of creating a Note.' },
        { answer: 'build', accepted: [], hint: 'Ends the chain: it runs the Note constructor, so createdAt is set.' },
      ],
      explanation: {
        whatItIs:
          'Lombok writes code while you compile. @RequiredArgsConstructor writes the constructor for final fields, and @Builder on the Note constructor adds Note.builder(), so you name each value instead of remembering the argument order.',
        goal:
          'Constructor injection with no hand-written constructor to forget, and readable object creation where only the constructor decides what callers may set.',
        bankingExample:
          'NoteService gets NoteRepository and NoteTitleNormalizer through the constructor Lombok writes. Note.builder().title(title).content(...).build() runs the constructor, so createdAt is set and no caller can pick an id.',
      },
    },
    {
      conceptId: 'code-easy-mapstruct-note-mapper',
      title: 'A MapStruct mapper for notes',
      task: 'Fill in the blanks so MapStruct writes NoteMapperImpl as a Spring bean, fails the build on unmapped fields, and fills updatedAt.',
      source: '04-common-libraries/02-mapstruct.md',
      language: 'java',
      code: `[[1]](componentModel = "spring", unmappedTargetPolicy = ReportingPolicy.[[2]])
public interface NoteMapper {

    [[3]](target = "updatedAt", source = "createdAt")
    NoteResponse toResponse(Note note);

    List<NoteResponse> toResponses(List<Note> notes);
}`,
      blanks: [
        { answer: '@Mapper', accepted: [], hint: 'Marks the interface so the mapping library writes its implementation class at compile time.' },
        { answer: 'ERROR', accepted: [], hint: 'Turns a response field with no source into a build failure instead of a warning.' },
        { answer: '@Mapping', accepted: [], hint: 'Says where one target field gets its value when no source field has the same name.' },
      ],
      explanation: {
        whatItIs:
          'MapStruct reads a @Mapper interface while the code compiles and writes NoteMapperImpl, which fills each field from the getter with the same name. componentModel = "spring" makes it a bean.',
        goal:
          'No swapped fields and no silent nulls: ReportingPolicy.ERROR fails the build when a target field has no source, and @Mapping handles the exceptions on purpose.',
        bankingExample:
          'NoteResponse has updatedAt but Note does not yet, so the build fails until @Mapping(target = "updatedAt", source = "createdAt") says a note was last changed when it was created. toResponses gets its loop for free.',
      },
    },
    {
      conceptId: 'code-easy-jackson-note-response',
      title: 'Shaping NoteResponse JSON with Jackson',
      task: 'Fill in the blanks so null fields are left out of the JSON and the isEmpty() helper is not sent to clients.',
      source: '04-common-libraries/03-jackson.md',
      language: 'java',
      code: `[[1]](JsonInclude.Include.[[2]])
public record NoteResponse(Long id, String title, String content, String color,
                           Instant createdAt, Instant updatedAt) {

    [[3]]
    public boolean isEmpty() {
        return content == null || content.isBlank();
    }
}`,
      blanks: [
        { answer: '@JsonInclude', accepted: [], hint: 'Decides which fields get written; here it leaves out the ones with no value.' },
        { answer: 'NON_NULL', accepted: [], hint: 'The inclusion rule that skips a field whose value is null.' },
        { answer: '@JsonIgnore', accepted: [], hint: 'Tells the JSON library that this getter-like method is not a field.' },
      ],
      explanation: {
        whatItIs:
          'Jackson writes every record component and every public isX() or getX() method as JSON. @JsonInclude(JsonInclude.Include.NON_NULL) drops null fields, and @JsonIgnore hides one method.',
        goal:
          'A deliberate JSON contract: clients do not have to handle "color":null on every note, and a helper meant for Java code does not leak into the API.',
        bankingExample:
          'Before the fix, POST /notes answered "color":null and "empty":false. After it, a note without a colour comes back with only its id, title, content and the two dates.',
      },
    },
    {
      conceptId: 'code-easy-rest-annotations',
      title: 'Mapping labels and status codes',
      task: 'Fill in the blanks so getNote reads the id from the path, creating a note answers 201, and deleting uses DELETE.',
      source: '10-common-annotations/03-everyday-annotations-cheat-sheet.md',
      language: 'java',
      code: `@RestController
@RequestMapping("/notes")
class NoteController {

    // the NoteService field and constructor as before

    @GetMapping("/{id}")                                       // GET /notes/7
    public NoteResponse getNote([[1]] @Positive Long id) {
        return noteService.getNote(id);
    }

    @PostMapping                                               // 201: a new note exists
    [[2]](HttpStatus.CREATED)
    public NoteResponse createNote(@Valid @RequestBody CreateNoteRequest request) {
        return noteService.createNote(request);
    }

    [[3]]("/{id}")                                    // 204: deleted, no body
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteNote(@PathVariable Long id) {
        noteService.deleteNote(id);
    }
}`,
      blanks: [
        { answer: '@PathVariable', accepted: [], hint: 'Reads the {id} part of the URL path into the parameter. deleteNote below uses it too.' },
        { answer: '@ResponseStatus', accepted: [], hint: 'Sets the HTTP status of a successful answer. It is also used on deleteNote below.' },
        { answer: '@DeleteMapping', accepted: [], hint: 'The mapping label for the HTTP method that removes a resource.' },
      ],
      explanation: {
        whatItIs:
          'Mapping labels pick the HTTP method and path (@GetMapping, @PostMapping, @DeleteMapping). @PathVariable reads {id} from the path, and @ResponseStatus sets the success status instead of the default 200.',
        goal:
          'An API that speaks HTTP clearly: 201 when something was created, 204 when there is nothing to return, and ids taken straight from the URL.',
        bankingExample:
          'GET /notes/7 returns note 7 with 200. POST /notes returns 201 with the new note. DELETE /notes/7 removes it and returns 204 with no body.',
      },
    },
  ],
};
