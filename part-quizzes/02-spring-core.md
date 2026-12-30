# Part 2 · Spring core — Part Quiz

Questions for [learning/02-spring-core](../learning/02-spring-core). Format: see [README.md](README.md).

## pq2-application-context

- type: identification
- lesson: 2.1
- clue: Spring's main IoC container. At startup it reads the bean definitions, creates every bean in dependency order and wires them; it extends BeanFactory with what real apps need.
- answer: `ApplicationContext`
- aliases: `application context`
- explanation: Everything Spring manages lives in it, from startup until it is closed at shutdown.

## pq2-ioc-meaning

- type: recall
- lesson: 2.1
- question: What does Inversion of Control mean?
- model_answer: Inversion of Control means flipping who controls object creation and wiring: instead of your
  code calling `new` to build its own dependencies, the Spring container creates the beans, wires them
  together, and manages their lifecycle.
- key_points:
  - Control of object creation and wiring flips from your code to Spring
  - Your code does not call `new` to build its own dependencies
  - The Spring container creates the beans, wires them, and manages their lifecycle

## pq2-configuration

- type: identification
- lesson: 2.2
- clue: Marks a class whose @Bean methods Spring calls through a proxy, so even when one factory method calls another, the single shared instance comes back.
- answer: `@Configuration`
- explanation: It is where you register objects you build yourself, like a Clock, as beans.

## pq2-component-vs-bean

- type: recall
- lesson: 2.2
- question: What is the difference between @Component and @Bean?
- model_answer: @Component goes on a class you own, and Spring creates the object through scanning. @Bean goes on a
  method, and you write the code that creates the object. Annotate your own classes; use @Bean for library types you
  cannot mark, or objects that need special setup, like a Clock.
- key_points:
  - @Component: on a class; Spring creates it through scanning
  - @Bean: on a method; you write the creation code
  - Own classes get @Component; library types get @Bean

## pq2-qualifier

- type: identification
- lesson: 2.3
- clue: Picks one specific bean by its name when several beans of the same type could be injected into one constructor parameter.
- answer: `@Qualifier`
- explanation: Spring injects by type; this, @Primary or injecting a List breaks the tie.

## pq2-why-constructor-injection

- type: recall
- lesson: 2.3
- question: Spring can inject through a constructor, a setter or a field. Why is constructor injection the recommended one?
- model_answer: The object can never exist with a missing dependency, because the constructor needs them all; the
  fields can be final. A unit test can create the class with plain new and pass fakes, without starting Spring. And a
  reader sees every dependency at a glance in one place. With a single constructor no @Autowired is needed.
- key_points:
  - Safety: never created with a missing dependency, fields can be final
  - Testing: plain new with fakes, no Spring needed
  - Clarity: every dependency visible in the constructor

## pq2-post-construct

- type: identification
- lesson: 2.4
- clue: Lifecycle annotation on a method that Spring calls once the bean has been created and all its dependencies injected, before the bean is used.
- answer: `@PostConstruct`
- explanation: Its partner for clean-up at shutdown is @PreDestroy.

## pq2-singleton-stateless

- type: recall
- lesson: 2.4
- question: Spring's default bean scope is singleton. Why must such a bean keep no per-request data in its fields?
- model_answer: There is one instance per ApplicationContext, and every request thread shares it. If it kept
  per-request data in a field, threads would overwrite each other's data, so one customer's transfer amount could leak
  into another's. Per-request data belongs in local variables and method parameters.
- key_points:
  - One shared instance, used by every thread at once
  - Request data in a field gets overwritten across threads
  - Keep per-request data in locals and parameters

## pq2-conditional-on-class

- type: identification
- lesson: 2.5
- clue: The condition on one of Spring Boot's automatic setup classes that switches it on only when a certain library class is present on the classpath, which is why adding a starter turns features on.
- answer: `@ConditionalOnClass`
- explanation: Boot checks it first and cheaply, so most auto-configuration candidates are skipped quickly.

## pq2-auto-config-backs-off

- type: recall
- lesson: 2.5
- question: How do your own beans win over the default beans Spring Boot creates for you automatically?
- model_answer: Your bean definitions are processed first. Boot's default @Bean methods are guarded by
  @ConditionalOnMissingBean, so when a bean of that type already exists the condition fails and Boot's version is
  skipped. This is called backing off.
- key_points:
  - Your beans are processed before Boot's defaults
  - @ConditionalOnMissingBean skips Boot's version (backing off)

## pq2-property-priority

- type: recall
- lesson: 2.6
- question: When the same setting is defined in several places, which source wins?
- model_answer: The higher-priority property source wins: command-line arguments beat environment variables, which beat
  profile-specific files like application-prod.yml, which beat application.yml.
- key_points:
  - Command line > environment variables > profile files > application.yml
  - A profile file like application-prod.yml overrides application.yml

## pq2-where-secrets-go

- type: recall
- lesson: 2.6
- question: Where should secrets like database passwords come from?
- model_answer: From the environment at runtime. The YAML file holds only a placeholder like ${DB_PASSWORD}, and the real
  value arrives through an environment variable or a secret store. Nothing secret is stored in Git or inside the jar.
- key_points:
  - The YAML holds only a placeholder like ${DB_PASSWORD}
  - The value comes from an environment variable or a secret store
  - Never in a file in Git or inside the jar

## pq2-configuration-properties

- type: identification
- lesson: 2.6
- clue: Binds a whole group of settings that share a prefix, such as bank.*, into one typed object like a BankProperties record; add @Validated to fail fast.
- answer: `@ConfigurationProperties`
- explanation: One typed object replaces many scattered @Value strings, so typos fail at startup instead of in production.
