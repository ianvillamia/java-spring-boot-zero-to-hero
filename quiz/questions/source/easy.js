// Source for questions/easy.json. Edit here, then run: npm run questions
// Each concept has three phrasings (v1, v2, v3) that test the same idea.
export default {
  level: 'easy',
  title: 'Easy',
  parts: ['01-history-and-why', '02-spring-core', '03-fundamentals', '04-common-libraries', '10-common-annotations'],
  concepts: [
    // ---------------- Part 1: history and why ----------------
    {
      conceptId: 'easy-why-spring',
      topic: 'Why Spring was created',
      source: '01-history-and-why/01-life-before-spring.md',
      questions: [
        'Explain what problems Spring was created to solve. What was painful about writing business logic with EJB 2 before Spring?',
        'Why would a team in 2003 move from EJB 2 to Spring? Walk through the main pains of the old model and how Spring answered each one.',
        'What goes wrong when every class must look up its own dependencies through JNDI and can only run inside an application server? How did Spring fix that?',
      ],
      keyPoints: [
        'EJB 2 needed many pieces for one small feature: a remote interface, a home interface, a bean class with lifecycle methods, and XML deployment descriptors',
        'Classes found their own dependencies with JNDI lookups, which tied the code to the application server',
        'Testing needed packaging and deploying to a heavy server, so feedback took minutes',
        "Spring's answer: plain Java classes (POJOs) and dependency injection, so dependencies are handed in instead of looked up",
        'Because dependencies are passed in, business logic can be unit tested with fakes, with no server',
      ],
      modelAnswer: {
        whatItIs:
          'Spring was a reaction to the heavy EJB 2 model. In EJB 2, one small feature needed a remote interface, a home interface, a bean class full of empty lifecycle methods, and XML files, and each class looked up what it needed through JNDI inside an application server.',
        goal:
          'Let developers write plain Java classes that receive their dependencies instead of looking them up, use far less XML, and test business rules in milliseconds without a server.',
        bankingExample:
          'In EJB 2, a deposit needed AccountServiceHome, a remote AccountService, AccountServiceBean and ejb-jar.xml, and a transfer had to look the service up by name. With Spring, AccountService is one plain class that gets an AccountRepository in its constructor, so a test can pass an in-memory fake repository.',
      },
    },
    {
      conceptId: 'easy-spring-vs-boot',
      topic: 'Spring vs Spring Boot',
      source: '01-history-and-why/03-spring-boot-arrives-2014.md',
      questions: [
        'What is the difference between Spring and Spring Boot? Explain the three big ideas Spring Boot added.',
        'Before 2014, getting a Spring web app to answer one HTTP request took a lot of setup. What did that setup involve, and how does Spring Boot remove it?',
        'Why would you say Spring Boot is not a different framework from Spring? Explain what Boot adds on top: starters, auto-configuration, and the embedded server.',
      ],
      keyPoints: [
        'Spring Framework gives the core (container, dependency injection, web, data access); Boot sits on top and does not replace it',
        "Starters: one dependency brings a tested set of libraries, and Boot's parent manages compatible versions",
        'Auto-configuration: Boot creates sensible default beans based on what is on the classpath, and steps back when you define your own',
        'Embedded server: Tomcat runs inside the app, packaged as one executable jar started with java -jar',
        'Before Boot: picking library versions by hand, writing web.xml and config, building a WAR and deploying it to an external Tomcat',
      ],
      modelAnswer: {
        whatItIs:
          'Spring Framework provides the container, dependency injection, web and data access. Spring Boot is built on top of it and adds starters, auto-configuration and an embedded web server, so the setup is almost automatic.',
        goal:
          'Start a production-ready app with very little setup, while keeping full control to override any default. The first thing you write is the bank, not the plumbing.',
        bankingExample:
          'Adding spring-boot-starter-webmvc and writing BankApplication with @SpringBootApplication is enough for AccountController to serve JSON. Boot sets up Spring MVC, Jackson and embedded Tomcat, and the bank ships as bank-app.jar, started with java -jar.',
      },
    },
    {
      conceptId: 'easy-javax-to-jakarta',
      topic: 'javax to jakarta',
      source: '01-history-and-why/04-where-things-stand-today.md',
      questions: [
        'Why did Spring Boot 3 change javax imports to jakarta? Did every javax package change?',
        'You copy an entity from an old tutorial and "import javax.persistence.Entity" does not compile in a Spring Boot 4 project. Explain why, and what you change.',
        'Explain the story behind the javax to jakarta rename, and how you spot code written for Spring Boot 2 when you read it today.',
      ],
      keyPoints: [
        'Java EE moved to the Eclipse Foundation and was renamed Jakarta EE',
        'The javax names could not be evolved there, so Jakarta EE 9 renamed the packages to jakarta.*; Spring Boot 3 / Spring Framework 6 adopted them',
        'Only the enterprise packages changed: persistence, validation, servlet, and annotations like @PostConstruct',
        'Standard JDK packages such as javax.sql.DataSource and javax.crypto did not change',
        'Signs of old code: javax imports, @MockBean in tests, old starter names like spring-boot-starter-web',
      ],
      modelAnswer: {
        whatItIs:
          'Java EE moved from Oracle to the Eclipse Foundation and was renamed Jakarta EE. The javax package names could not be evolved there, so Jakarta EE 9 renamed them to jakarta.*, and Spring Boot 3 (Spring Framework 6) moved to the new names.',
        goal:
          'Let the enterprise standards keep evolving in their new home. Only the enterprise packages changed; standard JDK packages like javax.sql and javax.crypto kept their old names.',
        bankingExample:
          'The Account entity imports jakarta.persistence.Entity and DepositRequest uses jakarta.validation.constraints.Positive. A tutorial using javax.persistence.Entity will not compile in the bank, while javax.sql.DataSource is still fine.',
      },
    },

    // ---------------- Part 2: Spring core ----------------
    {
      conceptId: 'easy-ioc-container',
      topic: 'IoC and the ApplicationContext',
      source: '02-spring-core/01-inversion-of-control-and-application-context.md',
      questions: [
        'Explain Inversion of Control and the role of the ApplicationContext in a Spring Boot app.',
        'What goes wrong if TransferService creates its own AccountRepository and FeeCalculator with "new"? How does Inversion of Control fix that?',
        'Why is it a good thing that a Spring app refuses to start when a needed bean is missing? Explain what the ApplicationContext does at startup.',
      ],
      keyPoints: [
        'IoC: a class only declares what it needs; something else creates those objects and hands them in',
        'The ApplicationContext is Spring\'s IoC container: it collects bean definitions (recipes), creates beans in dependency order, injects them, and manages their life',
        'Without IoC: the class must know how to build everything, objects get duplicated, a "new" inside the class cannot be swapped in tests, and one change touches many files',
        'A bean is a plain Java object; the only difference is that Spring creates and manages it',
        "Wiring mistakes (a missing bean, two candidates) fail at startup, not in the middle of a customer's request",
      ],
      modelAnswer: {
        whatItIs:
          'Inversion of Control means classes stop creating their own dependencies. The ApplicationContext, Spring\'s container, collects bean definitions, creates each bean once in the right order, passes dependencies in, and keeps the beans alive while the app runs.',
        goal:
          'Keep each class focused on its own job, avoid duplicate objects, make parts easy to swap for tests, and catch wiring mistakes when the app starts instead of during a request.',
        bankingExample:
          'TransferService only lists AccountRepository, TransactionRepository and FeeCalculator in its constructor. Spring builds them once and passes them in, and the same AccountRepository is shared with AccountService. If no FeeCalculator exists, the app fails at startup with a clear error.',
      },
    },
    {
      conceptId: 'easy-component-vs-bean',
      topic: '@Component vs @Bean',
      source: '02-spring-core/02-beans-component-bean-configuration.md',
      questions: [
        'What is the difference between @Component and @Bean? When would you use each one?',
        "You want java.time.Clock to be a bean that every service shares, but you can't edit the JDK's source code. How do you register it, and why can't you just use @Component?",
        'Why would you choose a @Bean method over putting @Service on a class? And why does Spring turn @Configuration classes into proxies?',
      ],
      keyPoints: [
        '@Component (and @Service, @Repository, @RestController) goes on your own class; Spring finds it by component scanning',
        '@Bean goes on a method in a @Configuration class; you write the code that creates the object and Spring keeps the result as a bean',
        "Use @Bean for library classes you can't annotate, or objects that need special setup",
        '@Configuration classes get a CGLIB subclass (proxy) so a @Bean method that calls another one gets the shared bean, not a new object',
        'Data classes like entities and request records are not beans',
      ],
      modelAnswer: {
        whatItIs:
          '@Component goes on a class you own, and Spring creates it through component scanning. @Bean goes on a method inside a @Configuration class: you write the code that builds the object, and Spring calls it once and keeps the result as a bean.',
        goal:
          'Annotate your own classes for the quick path, and use @Bean for classes from libraries or objects that need custom setup. @Configuration is proxied so @Bean methods that call each other still share one bean.',
        bankingExample:
          'AccountNumberGenerator is the bank\'s own class, so it has @Component. java.time.Clock comes from the JDK, so AppConfig has a @Bean method that returns Clock.systemUTC(), and every service gets the same Clock (tests can pass Clock.fixed instead).',
      },
    },
    {
      conceptId: 'easy-constructor-injection',
      topic: 'Constructor injection',
      source: '02-spring-core/03-dependency-injection.md',
      questions: [
        'Why is constructor injection preferred over field injection in Spring?',
        'A teammate writes "@Autowired private AccountRepository accountRepository;" in TransferService. What problems does this cause, and what would you change?',
        'Explain the three ways Spring can inject a dependency, which one you would pick for required dependencies, and why.',
      ],
      keyPoints: [
        'Three ways: constructor, setter, and field injection (@Autowired on a field, filled with reflection)',
        'Constructor injection lets fields be final, so they can never change after creation',
        'Required dependencies are guaranteed: the object can never exist half-built',
        'Easy unit tests without Spring: just call the constructor with fakes',
        'Dependencies are visible in one place (a huge constructor means the class does too much), circular dependencies fail at startup, and a single constructor needs no @Autowired',
      ],
      modelAnswer: {
        whatItIs:
          'Constructor injection passes dependencies as constructor parameters. Field injection lets Spring set private fields with reflection after creating the object, and setter injection calls setters after creation.',
        goal:
          'Objects that are always complete, with final fields that cannot change, easy to test with plain "new" and fakes, and honest about what they need. Circular dependencies show up at startup instead of hiding.',
        bankingExample:
          'TransferService takes AccountRepository, TransactionRepository and FeeCalculator in its only constructor, so no @Autowired is needed. A test simply writes new TransferService(fakeAccounts, fakeTransactions, amount -> BigDecimal.ZERO). With field injection, the test would need Spring or reflection to fill the private fields.',
      },
    },
    {
      conceptId: 'easy-several-candidates',
      topic: 'Several beans of one type',
      source: '02-spring-core/03-dependency-injection.md',
      questions: [
        'The bank has StandardFeeCalculator and PremiumFeeCalculator, both implementing FeeCalculator, and TransferService asks for one FeeCalculator. What happens, and how do you fix it?',
        'Explain how Spring chooses which bean to inject when several beans have the same type. What are your options?',
        'What does the startup error "expected single matching bean but found 2" mean, and what are three clean ways to solve it?',
      ],
      keyPoints: [
        'Spring injects by type; with two matching beans it refuses to guess and the app fails at startup',
        '@Primary marks the default choice among several candidates',
        '@Qualifier("beanName") picks the exact bean at one injection point, and it wins over @Primary',
        'Injecting List<FeeCalculator> or Map<String, FeeCalculator> gives all of them, so the choice can be made at runtime',
        'The default bean name is the class name with a lowercase first letter (premiumFeeCalculator)',
      ],
      modelAnswer: {
        whatItIs:
          'Spring matches dependencies by type. When two beans fit, it stops at startup with "expected single matching bean but found 2" instead of guessing.',
        goal:
          'Remove the ambiguity while still allowing several implementations: @Primary for a default, @Qualifier to name the exact bean (it wins over @Primary), or a List or Map to get all of them.',
        bankingExample:
          'Marking StandardFeeCalculator with @Primary gives TransferService the standard fee. A special report can ask for @Qualifier("premiumFeeCalculator"). A service that picks the fee per customer plan can inject List<FeeCalculator> or Map<String, FeeCalculator>.',
      },
    },
    {
      conceptId: 'easy-singleton-stateless',
      topic: 'Singleton scope and thread safety',
      source: '02-spring-core/04-bean-scopes-and-lifecycle.md',
      questions: [
        'What is the default bean scope in Spring, and is a bean in that scope thread-safe?',
        'TransferService stores the current transfer amount in a field called currentAmount. What goes wrong when many customers transfer money at the same time, and how would you fix it?',
        'Explain why Spring singletons should be stateless, and what the rule "fields hold dependencies, method calls hold data" means.',
      ],
      keyPoints: [
        'The default scope is singleton: one shared object per ApplicationContext (not per JVM)',
        'Each HTTP request runs on its own thread, so many threads use the same singleton at the same time',
        'Spring does not make it thread-safe for you; it is safe only if it keeps no per-request data in its fields',
        'Per-request data in a field gets overwritten by other threads (wrong amount, wrong account), and the bug only shows under load',
        'Fix: keep per-request data in local variables and method parameters; fields hold only dependencies and settings',
      ],
      modelAnswer: {
        whatItIs:
          'The default scope is singleton: one shared object per container, used by every request. Spring does not make it thread-safe; it is safe only if it is stateless, meaning its fields hold only other beans and settings.',
        goal:
          'Share one efficient object across all requests without data from one request leaking into another. Per-request data lives in local variables and parameters, and each thread has its own copy of those.',
        bankingExample:
          'If TransferService saves request.amount() in a currentAmount field, request 1 (100.00) can be overwritten by request 2 (5,000.00) before it withdraws, so the wrong amount leaves the account. Keeping "BigDecimal amount = request.amount();" as a local variable fixes it.',
      },
    },
    {
      conceptId: 'easy-auto-configuration',
      topic: 'How auto-configuration decides',
      source: '02-spring-core/05-how-auto-configuration-works.md',
      questions: [
        'How does Spring Boot auto-configuration decide which beans to create?',
        'You add spring-boot-starter-data-jpa and a database URL, and suddenly the app has a DataSource, an EntityManagerFactory and working repositories, without you writing any @Bean. Explain what happened.',
        "What does @ConditionalOnMissingBean do, why does it matter, and how would you find out why a bean was or wasn't auto-configured?",
      ],
      keyPoints: [
        'A starter only puts libraries on the classpath; it does not create beans by itself',
        'Boot reads candidate auto-configuration classes from META-INF/spring/...AutoConfiguration.imports files',
        'Each class and @Bean method is guarded by conditions such as @ConditionalOnClass, @ConditionalOnMissingBean and @ConditionalOnProperty',
        'Your own beans are processed first, so @ConditionalOnMissingBean lets Boot back off when you define your own bean of that type',
        'debug: true (or --debug, or /actuator/conditions) prints the condition evaluation report showing what matched and why',
      ],
      modelAnswer: {
        whatItIs:
          'Auto-configuration classes are ordinary configuration classes full of @Bean methods, listed in AutoConfiguration.imports files and guarded by conditions on the classpath, the existing beans, and the settings. Only the ones whose conditions pass create beans.',
        goal:
          'Give sensible defaults for common setups while letting the app replace any of them. Because your beans are registered first, @ConditionalOnMissingBean makes Boot back off, and the condition report shows every decision.',
        bankingExample:
          'The JPA starter and the PostgreSQL driver are on the classpath and spring.datasource.url is set, so Boot creates a HikariCP DataSource, an EntityManagerFactory, a transaction manager and the AccountRepository implementation. If the bank defines its own DataSource bean, Boot skips its pool, but JPA still works on top of the bank\'s one.',
      },
    },
    {
      conceptId: 'easy-configuration-profiles',
      topic: 'Configuration, profiles and secrets',
      source: '02-spring-core/06-profiles-and-configuration.md',
      questions: [
        'How can one Spring Boot jar run with different settings on a laptop and in production? Explain where settings come from, which source wins, how profiles work, and how secrets stay out of Git.',
        'Explain how Spring Boot decides the value of a setting like bank.max-transfer-amount when it is set in several places. Include profiles, and how you would handle the database password.',
        'What goes wrong if you write the production database URL and password straight into application.yml? Describe the better setup using property sources, profiles and placeholders.',
      ],
      keyPoints: [
        'Settings live outside the code, so the same jar runs everywhere and only the settings change',
        'Higher-priority sources win: command-line arguments > environment variables > application-{profile}.yml > application.yml',
        'A profile (dev, test, prod) is activated with SPRING_PROFILES_ACTIVE and adds its file on top of application.yml; @Profile switches beans on or off',
        'Secrets use placeholders like ${DB_PASSWORD}, filled from environment variables or a secret store at runtime, never written in files in Git',
        'A group of settings is best read with @ConfigurationProperties into a typed record (BankProperties), which can be validated at startup',
      ],
      modelAnswer: {
        whatItIs:
          'Spring Boot reads settings from many property sources and the higher-priority one wins: command line, then environment variables, then profile files like application-prod.yml, then application.yml. A profile is a named set of settings that is added on top when it is active.',
        goal:
          'Ship one jar with safe defaults and let each environment override only what it needs, while passwords arrive at runtime through environment variables so nothing secret ends up in Git or in the jar.',
        bankingExample:
          'application.yml sets bank.max-transfer-amount to 10000.00 and spring.datasource.password to ${DB_PASSWORD}. With SPRING_PROFILES_ACTIVE=prod, application-prod.yml raises the limit to 25000.00 and reads the URL from DB_URL, while only the production server knows DB_PASSWORD. TransferService reads the limit from the BankProperties record.',
      },
    },

    // ---------------- Part 3: fundamentals ----------------
    {
      conceptId: 'easy-springbootapplication',
      topic: '@SpringBootApplication and the main class',
      source: '03-fundamentals/02-main-class-and-springbootapplication.md',
      questions: [
        'What does @SpringBootApplication do, and why must the main class sit in the base package?',
        'The bank starts fine, but every request to /api/accounts returns 404. You notice BankApplication was moved into com.example.bank.config. Explain why this breaks the app.',
        'Break @SpringBootApplication into the three annotations it is made of, explain what each one does, and say where the main class must live.',
      ],
      keyPoints: [
        'It combines @SpringBootConfiguration, @EnableAutoConfiguration and @ComponentScan',
        '@SpringBootConfiguration: the class can define beans; @EnableAutoConfiguration: Boot adds default beans; @ComponentScan: finds @Component, @Service, @RestController classes',
        "Component scanning starts at the main class's package and goes down into its sub-packages",
        'If the main class sits in a sub-package, classes outside it (like AccountController) are never registered, so requests get 404',
        'SpringApplication.run prepares settings, creates the context, scans, auto-configures, creates beans, starts embedded Tomcat, and announces ready',
      ],
      modelAnswer: {
        whatItIs:
          '@SpringBootApplication is a shortcut for @SpringBootConfiguration, @EnableAutoConfiguration and @ComponentScan. It marks the starting point, turns on auto-configuration, and scans for components starting from its own package.',
        goal:
          'One annotation sets the app up. Putting the main class in the base package means every controller, service and repository below it is found without extra configuration.',
        bankingExample:
          'BankApplication sits in com.example.bank, so com.example.bank.account.AccountController and com.example.bank.transfer.TransferService are both found. If BankApplication moved into com.example.bank.config, only that package would be scanned, and GET /api/accounts/1 would return 404.',
      },
    },
    {
      conceptId: 'easy-layers',
      topic: 'Controller, service, repository',
      source: '03-fundamentals/10-layered-architecture-and-how-it-all-connects.md',
      questions: [
        "Why do we split a Spring Boot app into controller, service and repository layers? What is each layer's job?",
        'A teammate checks the balance and calls accountRepository directly inside AccountController. What goes wrong with that, and where should that code go?',
        'Explain what each of the three layers is allowed to do and not do, which direction the calls go, and where @Transactional belongs.',
      ],
      keyPoints: [
        'Controller speaks HTTP: maps URLs, reads input, calls one service method, returns a response; no business rules or database calls',
        'Service holds the business rules and owns the transaction boundary (@Transactional); it knows nothing about HTTP',
        'Repository loads and saves entities (a Spring Data interface); no business rules',
        'Calls only go one way: controller -> service -> repository',
        'Benefits: rules are not duplicated across entry points (REST, scheduled jobs, messages), each part can be tested alone, and a change stays in one layer',
      ],
      modelAnswer: {
        whatItIs:
          'A way to organize code by job: the controller handles HTTP, the service holds the business rules, and the repository talks to the database. A request travels down the layers and the answer travels back up.',
        goal:
          'Each class has one reason to change, rules are not copied into every entry point, the service is the natural home for the transaction, and each part can be tested on its own.',
        bankingExample:
          'AccountController.deposit only reads the id and DepositRequest and calls accountService.deposit. AccountService loads the account through AccountRepository, calls account.deposit, saves a DEPOSIT Transaction row, all inside @Transactional. A scheduled job can reuse the same service and its rules.',
      },
    },
    {
      conceptId: 'easy-dto-vs-entity',
      topic: 'DTOs vs entities',
      source: '03-fundamentals/06-dtos-vs-entities.md',
      questions: [
        "What is a DTO, why shouldn't a REST API return or accept JPA entities directly, and where should the mapping happen?",
        "What goes wrong if the 'open account' endpoint accepts the Account entity as its request body and returns it as its response? How would you fix it, and where would you do the mapping?",
        'Explain the difference between an entity and a DTO, the problems you avoid by keeping them apart, and where entity-to-DTO mapping should happen.',
      ],
      keyPoints: [
        'Entity = the shape of the database (a table row); DTO = the shape of the API, it only carries data',
        'Returning entities leaks fields you did not mean to share and glues the API to the database structure',
        'Accepting entities allows mass assignment: a client can send balance or status and set them',
        'Entities with lazy relations cause lazy-loading errors and endless JSON loops (owner -> accounts -> owner)',
        'Use small request and response records as DTOs, and map inside the service while the transaction is still open',
      ],
      modelAnswer: {
        whatItIs:
          'An entity matches a database row; a DTO is a simple object that only carries data in or out of the API. Keeping them separate means you choose exactly which fields come in and go out.',
        goal:
          'Avoid data leaks, mass assignment, lazy-loading errors and endless JSON loops, and keep the API stable when the database changes. Mapping happens in the service, while the transaction is open.',
        bankingExample:
          'If Account were the request body for opening an account, a client could send "balance": 1000000. CreateAccountRequest(Long customerId) has no balance field to abuse. AccountService returns AccountResponse.from(account), which flattens the owner into ownerName inside the @Transactional method.',
      },
    },
    {
      conceptId: 'easy-validation',
      topic: 'Validation vs business rules',
      source: '03-fundamentals/07-validation.md',
      questions: [
        "How does request validation work in Spring Boot? And should 'insufficient funds' be a validation annotation?",
        "A client sends one deposit with amount -50 and another with no amount at all. Walk through how Spring Boot rejects both, and explain why a balance check doesn't belong in a validation annotation.",
        'Explain the difference between input validation and business rules, using @Valid, constraint annotations, and the insufficient funds case.',
      ],
      keyPoints: [
        'Add spring-boot-starter-validation, put constraint annotations on the DTO fields, and mark the controller parameter with @Valid',
        'Validation runs while Spring builds the method arguments; on failure it throws MethodArgumentNotValidException and returns 400 without calling the method',
        'Most constraints let null pass, so combine them: @NotNull @Positive, @NotBlank @Email',
        'Validation checks whether input is well-formed on its own, without the database',
        'Business rules like insufficient funds need current data, so they live in the service or entity (Account.withdraw) and protect every entry point',
      ],
      modelAnswer: {
        whatItIs:
          'Constraint annotations on request DTO fields, checked by Hibernate Validator when the controller parameter has @Valid. If any rule fails, Spring answers 400 before your method runs.',
        goal:
          'Reject malformed input at the edge, cheaply and in one place, while business rules that depend on stored data stay in the service and entity, where they protect every entry point.',
        bankingExample:
          'DepositRequest(@NotNull @Positive BigDecimal amount) with @Valid @RequestBody turns -50 and a missing amount into 400s, and AccountService.deposit is never called. A withdrawal of 100.00 is valid input; Account.withdraw compares it with the balance and throws InsufficientFundsException.',
      },
    },
    {
      conceptId: 'easy-error-handling',
      topic: 'Global error handling',
      source: '03-fundamentals/08-error-handling.md',
      questions: [
        'How do you handle exceptions globally in a Spring Boot REST API, and which status codes would you use?',
        'Without any error handling, a missing account comes back as a 500, maybe with a stack trace. What is wrong with that, and how do you fix it in one place?',
        "Explain @RestControllerAdvice, @ExceptionHandler and ProblemDetail, and how you would map 'not found', validation, and 'insufficient funds' errors.",
      ],
      keyPoints: [
        'Services throw business exceptions (AccountNotFoundException, InsufficientFundsException) that know nothing about HTTP',
        'One @RestControllerAdvice class with @ExceptionHandler methods maps them for all controllers; the closest matching handler wins',
        'ProblemDetail (RFC 9457) gives every error the same JSON shape: type, title, status, detail, instance, plus extra fields like errors',
        '400 for malformed input, 404 for not found, 422 for business-rule refusals, 500 for anything unexpected',
        'A catch-all for Exception logs the full error but returns a generic message; never send stack traces to the client',
      ],
      modelAnswer: {
        whatItIs:
          'A @RestControllerAdvice class with @ExceptionHandler methods. When an exception escapes a controller, Spring calls the handler whose exception type matches most closely, and the handler returns a ProblemDetail.',
        goal:
          'One place that gives every error the right status code and the same standard JSON shape, without try/catch in every controller and without leaking internals.',
        bankingExample:
          'GlobalExceptionHandler maps AccountNotFoundException to 404, InsufficientFundsException to 422, MethodArgumentNotValidException to 400 with an errors list, and any other Exception to a generic 500 after log.error records the details.',
      },
    },
    {
      conceptId: 'easy-package-by-feature',
      topic: 'Package by feature',
      source: '03-fundamentals/09-package-structure-by-feature.md',
      questions: [
        'Package by layer or package by feature: which does the bank use, and why?',
        'Your app has top-level folders controller, service, repository and model, each with dozens of classes. What problems does that cause as the app grows, and what would you change?',
        "Explain how package by feature lets you hide a feature's internals, and what rules keep features from getting tangled.",
      ],
      keyPoints: [
        'Package by layer groups classes by technical role; package by feature groups them by business area (account, customer, transfer, ...)',
        'Each feature folder holds its full vertical slice: controller, service, repository, entity, DTOs, exceptions',
        'A change to one feature stays in one folder, and code is easy to find',
        'Package-private visibility hides helpers (like AccountNumberGenerator) from other features; only the real API is public',
        'Dependencies between features point one way with no cycles, and the main class sits in the base package above all features',
      ],
      modelAnswer: {
        whatItIs:
          'Package by layer puts all controllers together, all services together, and so on. Package by feature puts everything for one business area together, like all account code in com.example.bank.account.',
        goal:
          'Keep related code together, let each feature hide its internals with package-private visibility, and make features easier to change, test, or split out later.',
        bankingExample:
          'The account package holds AccountController, AccountService, AccountRepository, Account, the DTOs and InsufficientFundsException. AccountNumberGenerator is package-private, so TransferService in the transfer package cannot call it. Transfer depends on account, never the other way round.',
      },
    },

    // ---------------- Part 4: Everyday Spring Boot Tools ----------------
    {
      conceptId: 'easy-lombok-entities',
      topic: 'Lombok vs Java records',
      source: '04-common-libraries/01-lombok.md',
      questions: [
        'How does Lombok generate code, and why does the course keep @Data off the Note class?',
        'A teammate swaps @Getter for @Data on Note. What can go wrong, and which Lombok annotations would you use on Note and NoteService instead?',
        'Explain when Lombok does its work, and when the Notes app uses a record instead of a Lombok class.',
      ],
      keyPoints: [
        'Lombok is an annotation processor: it adds methods to the class while javac compiles, with no cost at runtime',
        '@RequiredArgsConstructor writes the constructor for final fields, so NoteService keeps constructor injection without typing it',
        '@Data adds setters (setId and setCreatedAt come back) and builds equals/hashCode from every field, so a HashSet loses a note after setContent',
        'Note gets @Getter, plus @Builder on its constructor (not the class), so only the server sets id and createdAt',
        'Records for data created once and never changed (CreateNoteRequest, NoteResponse); Lombok only for classes that cannot be records',
      ],
      modelAnswer: {
        whatItIs:
          'Lombok is an annotation processor: a compiler plug-in that adds constructors, getters and builders to your classes while they compile. @Data is a bundle of getters, setters, equals, hashCode and toString built from every field.',
        goal:
          'Remove repeated code without changing how the app runs, while keeping Note safe: only the server sets its id and date, and its identity does not shift when its text changes.',
        bankingExample:
          'NoteService uses @RequiredArgsConstructor for its final NoteRepository and NoteTitleNormalizer. Note uses @Getter, with @Builder on its constructor. With @Data instead, setCreatedAt comes back and seen.contains(note) prints false after setContent. CreateNoteRequest and NoteResponse are records.',
      },
    },
    {
      conceptId: 'easy-mapstruct',
      topic: 'MapStruct mappers',
      source: '04-common-libraries/02-mapstruct.md',
      questions: [
        'What does MapStruct do, and why is a generated NoteMapper safer than copying fields by hand?',
        'A teammate adds color to Note and NoteResponse, and clients start getting the colour as the content. How would MapStruct have prevented this, and how do you make a forgotten field fail the build?',
        'Explain how MapStruct writes NoteMapperImpl at compile time, and what componentModel, unmappedTargetPolicy and @Mapping are for.',
      ],
      keyPoints: [
        'MapStruct is an annotation processor: you declare a @Mapper interface and it writes the implementation (NoteMapperImpl) at compile time, with no reflection',
        'It matches fields by name, so two String arguments cannot swap places as they can in new NoteResponse(...)',
        'componentModel = "spring" makes the generated class a bean that NoteService can inject',
        'unmappedTargetPolicy = ReportingPolicy.ERROR turns a field with no source into a build failure instead of a warning and null',
        '@Mapping(target = ..., source = ...) handles the exceptions; with Lombok, list Lombok first and add lombok-mapstruct-binding',
      ],
      modelAnswer: {
        whatItIs:
          'MapStruct is a library that writes entity-to-DTO copying code while the app compiles. You write an interface marked @Mapper, and it generates a plain Java class that fills each target field from the source getter with the same name.',
        goal:
          'No positional slips and no silently missing fields: mistakes show up as build errors, long before a client sees wrong or null JSON, and the generated code is as fast as hand-written code.',
        bankingExample:
          'By hand, note.getColor() in the wrong slot sent "content":"yellow". NoteMapper with @Mapper(componentModel = "spring", unmappedTargetPolicy = ReportingPolicy.ERROR) pairs color with getColor() by name, and @Mapping(target = "updatedAt", source = "createdAt") fills the field Note does not have yet.',
      },
    },
    {
      conceptId: 'easy-jackson',
      topic: 'Jackson JSON gotchas',
      source: '04-common-libraries/03-jackson.md',
      questions: [
        'How does Spring turn a returned NoteResponse into JSON, and what happens to a JSON field that CreateNoteRequest does not have?',
        'After a refactor, POST /notes saves notes without their text, responses show "empty":false, and a date format answers 500. Explain what Jackson is doing in each case and how to fix it.',
        'Explain serialization and deserialization in a Spring Boot 4 API, and name the Jackson annotations you would use to shape a NoteResponse.',
      ],
      keyPoints: [
        "Jackson serializes (object to JSON) and deserializes (JSON to object) through Spring MVC's message converter, using one shared JsonMapper that Spring Boot configures",
        'Spring Boot 4 uses Jackson 3 (tools.jackson); the annotations stay in com.fasterxml.jackson.annotation',
        'Unknown JSON fields are ignored, so a renamed field is lost in silence: pin the name with @JsonProperty, or set fail-on-unknown-properties: true',
        'Null fields are written and public isX()/getX() helpers become fields: use @JsonInclude(NON_NULL) and @JsonIgnore',
        'Keep Instant as ISO-8601 text; a @JsonFormat pattern without a timezone fails with 500 after the note is saved',
      ],
      modelAnswer: {
        whatItIs:
          "Jackson is the library that turns Java objects into JSON and back. Spring MVC's message converter hands every @RequestBody and every return value to the one JsonMapper bean Spring Boot sets up.",
        goal:
          'Keep the JSON contract deliberate and stable: controllers return plain records, and a few annotations fix the defaults that surprise people, checked with curl because these bugs are invisible in the Java code.',
        bankingExample:
          'NoteResponse gets @JsonInclude(JsonInclude.Include.NON_NULL), so a note without a colour has no "color":null, and @JsonIgnore on isEmpty(). After renaming content to text, @JsonProperty("content") keeps the JSON name, so the text clients send is no longer dropped.',
      },
    },
    {
      conceptId: 'easy-springdoc',
      topic: 'SpringDoc OpenAPI and Swagger UI',
      source: '04-common-libraries/04-springdoc-openapi.md',
      questions: [
        'What is the difference between OpenAPI, Swagger UI and SpringDoc, and where does SpringDoc get its information?',
        'The generated docs say POST /notes answers 200, but it really answers 201, 400 and 409. Why, and how do you fix the docs?',
        'Explain how you would document the Notes API with SpringDoc: what you add, which URLs appear, and how you keep the docs out of production.',
      ],
      keyPoints: [
        'OpenAPI is the standard description format, Swagger UI is the page that draws it, and SpringDoc builds the document from Spring controllers',
        'springdoc-openapi-starter-webmvc-ui serves /v3/api-docs and /swagger-ui.html, where Try it out sends real requests',
        'The document comes from the running code: endpoints, signatures, DTO fields with their Jackson names, and validation rules (@Size becomes maxLength)',
        'Statuses chosen inside the method or by an exception handler are invisible: add @Operation and one @ApiResponse per real status, with ProblemDetail for errors',
        'Turn the docs off in production with springdoc.api-docs.enabled: false and springdoc.swagger-ui.enabled: false in a prod profile',
      ],
      modelAnswer: {
        whatItIs:
          'SpringDoc is a library that reads your Spring MVC controllers and serves an OpenAPI document, a standard JSON description of every endpoint, at /v3/api-docs, plus Swagger UI at /swagger-ui.html to read and try it.',
        goal:
          'Give front-end teams, testers and future you accurate docs built from the code, so they cannot drift, and a quick way to try each endpoint by hand.',
        bankingExample:
          'SpringDoc first documented POST /notes as 200 only, because HttpStatus.CREATED is chosen inside the method. @Operation(summary = "Create a note") and @ApiResponse for 201, 400 and 409, with ProblemDetail for the errors, made the docs match. application-prod.yml turns both URLs off.',
      },
    },

    // ---------------- Part 10: common annotations ----------------
    {
      conceptId: 'easy-annotation-retention',
      topic: 'What an annotation is, and retention',
      source: '10-common-annotations/01-how-annotations-actually-work.md',
      questions: [
        'What is an annotation, who reads it, and why does a custom annotation need @Retention(RetentionPolicy.RUNTIME)?',
        'You wrote a custom annotation for the Notes app. It compiles and the app starts, but nothing ever reacts to it. Explain what an annotation really is, who can read it, and which setting is probably missing.',
        'Explain the three kinds of annotation readers and the three retention policies, with a Notes app example of each.',
      ],
      keyPoints: [
        'An annotation is metadata, a label on code; it does nothing until something reads it',
        'Readers: the compiler (@Override), annotation processors at compile time (Lombok), and frameworks at runtime using reflection (Spring, Hibernate)',
        'Retention SOURCE: compiler only (@Override, Lombok); CLASS: the default, kept in the .class file but invisible to reflection; RUNTIME: visible while the app runs',
        'A custom annotation that Spring must read as an object needs RUNTIME; with CLASS it is silently ignored',
        '@Target limits where the annotation is allowed; @GetMapping on a class fails the build',
      ],
      modelAnswer: {
        whatItIs:
          'An annotation is metadata attached to code. The compiler, an annotation processor, or a framework using reflection has to read it and act on it; by itself it does nothing. @Retention says how long it is kept: SOURCE, CLASS (the default) or RUNTIME.',
        goal:
          'Describe what code needs (a transaction, a bean, a validation rule) without writing how in every class. Anything a framework reads while the app runs must be RUNTIME, because CLASS is invisible to reflection.',
        bankingExample:
          '@Transactional on NoteService.createNote holds no transaction code; Spring reads it at startup and builds a proxy. javap finds @Entity in Note.class but not Lombok\'s @Getter, which is SOURCE. The custom @LogExecutionTime needs @Retention(RetentionPolicy.RUNTIME), or TimingAspect never receives it.',
      },
    },
    {
      conceptId: 'easy-meta-annotations',
      topic: 'Meta-annotations and composed annotations',
      source: '10-common-annotations/01-how-annotations-actually-work.md',
      questions: [
        "Spring's scanner looks for @Component, yet NoteService, marked only @Service, still becomes a bean. Explain meta-annotations and how Spring follows them.",
        'What is a composed annotation? Use @RestController, @SpringBootApplication and @GetMapping as examples.',
        'Why does NoteService.class.isAnnotationPresent(Component.class) return false, while Spring still registers NoteService as a component?',
      ],
      keyPoints: [
        'A meta-annotation is an annotation placed on another annotation\'s declaration',
        '@Service is itself annotated with @Component; Spring checks for @Component on the class or on any of its annotations, at any depth',
        "Plain Java reflection (isAnnotationPresent) does not follow meta-annotations; Spring's AnnotatedElementUtils does",
        'Composed annotations: @RestController = @Controller + @ResponseBody; @SpringBootApplication = three annotations; @GetMapping = @RequestMapping(method = GET)',
      ],
      modelAnswer: {
        whatItIs:
          'A meta-annotation is an annotation on another annotation. Spring follows meta-annotations at any depth, so a composed annotation counts as all the annotations it carries. Plain reflection only sees labels written directly on the class.',
        goal:
          'Build meaningful shortcuts out of basic annotations, so code says what a class is for while Spring still sees the underlying annotations.',
        bankingExample:
          '@Service on NoteService carries @Component, so component scanning registers it. isAnnotationPresent(Component.class) prints false, while AnnotatedElementUtils.hasAnnotation(NoteService.class, Component.class) prints true. @RestController on NoteController carries @Controller and @ResponseBody.',
      },
    },
    {
      conceptId: 'easy-http-methods',
      topic: 'HTTP methods and idempotency',
      source: '10-common-annotations/03-everyday-annotations-cheat-sheet.md',
      questions: [
        'What is the difference between PUT and PATCH, and what does idempotent mean? Which HTTP method fits creating a note, and why?',
        'Explain which HTTP method and success status you would use to read a note, create a note, replace a note, and delete a note, and which of these are safe to repeat.',
        'Why is creating a note a POST and not a PUT? Explain idempotency, the meaning of each HTTP method, and the status codes for "created" and "no body".',
      ],
      keyPoints: [
        'GET reads and changes nothing; POST creates something or runs an action; PUT replaces the whole resource; PATCH changes part of it; DELETE removes it',
        'Idempotent means doing it twice has the same effect as doing it once; GET, PUT and DELETE are idempotent, POST is not',
        'Two POST /notes calls try to create two notes, so a POST is not safe to retry blindly',
        '201 Created for a new resource (@ResponseStatus(HttpStatus.CREATED)), 204 No Content when there is no body',
        'No matching path gives 404; a matching path with the wrong method gives 405',
      ],
      modelAnswer: {
        whatItIs:
          'Each HTTP method tells the client what a request does: GET reads, POST creates or acts, PUT replaces, PATCH changes part, DELETE removes. Idempotent means repeating the request has the same effect as sending it once.',
        goal:
          'Clients and proxies know whether a retry is safe, and the status code tells them what happened (201 created, 204 no body).',
        bankingExample:
          'GET /notes/1 reads (200). POST /notes creates a note with @ResponseStatus(HttpStatus.CREATED). PUT /notes/1 replaces its title and content (200). DELETE /notes/1 returns 204. Sending POST /notes twice tries to create two notes, and PATCH /notes/1 gets 405 because the Notes app has no PATCH mapping.',
      },
    },
    {
      conceptId: 'easy-custom-annotation',
      topic: 'Writing your own annotation',
      source: '10-common-annotations/02-writing-your-own-annotation.md',
      questions: [
        'How do you write a custom annotation in Spring, and what gives it any behaviour? Use a method-timing annotation as the example.',
        'You put your own @LogExecutionTime on NoteService.createNote, but nothing is ever logged. Explain the pieces a custom annotation needs and the likely causes.',
        'Walk through @LogExecutionTime end to end: its declaration, its attribute, the aspect that reads it, and why RUNTIME retention matters.',
      ],
      keyPoints: [
        'Declare it with @interface, plus @Target(ElementType.METHOD) and @Retention(RetentionPolicy.RUNTIME)',
        'It needs a reader: an @Aspect with @Around("@annotation(...)") that matches every method carrying the label',
        'Attributes are declared like methods, with defaults: long warnAboveMs() default 500',
        'Binding the label as a parameter, @annotation(label), lets the aspect read its attributes; that needs RUNTIME retention',
        'Proxy rules apply: calls on this, private methods and objects made with new skip the aspect',
      ],
      modelAnswer: {
        whatItIs:
          'A custom annotation is a label you declare with @interface, with @Target for where it may go and @Retention(RetentionPolicy.RUNTIME) so it is there while the app runs. On its own it does nothing; an aspect whose @Around rule matches the label gives it behaviour.',
        goal:
          'Mark exactly the methods that need shared behaviour such as timing, and keep that code in one aspect instead of in every method.',
        bankingExample:
          '@LogExecutionTime(warnAboveMs = 200) on NoteService.createNote is read by TimingAspect with @Around("@annotation(label)"), which logs "NoteService.createNote(..) took 251 ms (limit 200 ms)" at WARN. Without @Retention(RetentionPolicy.RUNTIME) the app still starts, but the timing line silently disappears.',
      },
    },
    {
      conceptId: 'easy-enable-annotations-proxies',
      topic: '@Enable... annotations and proxies',
      source: '10-common-annotations/01-how-annotations-actually-work.md',
      questions: [
        '@Async, @Scheduled, @Cacheable and @PreAuthorize all share one design. Explain the @Enable... switch, the proxy behind them, and when they silently do nothing.',
        'A developer adds @Cacheable("notes") to NoteService.getNote but it never caches, and @PreAuthorize on deleteNote never checks anything. Explain two likely causes.',
        'Explain what @EnableAsync, @EnableScheduling, @EnableCaching and @EnableMethodSecurity actually do, and why calling an annotated method from the same class skips the feature.',
      ],
      keyPoints: [
        'Each @Enable... annotation registers a bean post-processor that looks for its method labels',
        'The post-processor wraps beans that carry those labels in a proxy, which adds the behaviour around each call',
        'Without the @Enable... annotation, the method labels are silently ignored, with no error',
        'Calls from inside the same class (self-invocation) skip the proxy, so the feature does not apply',
      ],
      modelAnswer: {
        whatItIs:
          'An @Enable... annotation registers a bean post-processor. At startup it uses reflection to find beans whose methods carry the matching labels, and wraps them in a proxy; the proxy runs the extra behaviour (async, timer, cache, security check) around each call.',
        goal:
          'Switch a whole feature on in one place and mark only the methods it applies to. Knowing it works through proxies explains why it silently does nothing without the switch, or when a method calls another method in the same class.',
        bankingExample:
          'With @EnableCaching, @Cacheable("notes") on NoteService.getNote works; without it, every read still hits the database and no error appears. noteService.getClass() prints NoteService$$SpringCGLIB$$0, the proxy. A call on this inside NoteService never passes the proxy, so the labels on the called method are skipped.',
      },
    },
  ],
};
