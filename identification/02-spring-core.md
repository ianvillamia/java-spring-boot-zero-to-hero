# Part 2 · Spring core

Identification items for [learning/02-spring-core](../learning/02-spring-core). Format: see [README.md](README.md).

## inversion-of-control

- lesson: 2.1
- answer: `Inversion of Control`
- aliases: `IoC`
- v1: The principle where a class no longer creates the objects it needs; something else creates them and hands them over, so the control is turned around. (three words)
- v2: Your TransferService just declares "I need an AccountRepository" and never calls new on it; a container builds the repository and passes it in. Which principle is that? (three words)
- explanation: It is the idea behind the whole framework; dependency injection is how Spring carries it out.

## application-context

- lesson: 2.1
- answer: `ApplicationContext`
- aliases: `application context`
- v1: Spring's main IoC container: the object that creates every bean at startup, wires them together and hands them out.
- v2: SpringApplication.run(...) returns this object, and you could call getBean(TransferService.class) on it. What is its type?
- explanation: Everything Spring manages lives in it; it is built at startup and closed at shutdown.

## component

- lesson: 2.2
- answer: `@Component`
- v1: The generic stereotype annotation: put it on a class and the classpath scan finds it, creates one managed object and registers it as a bean.
- v2: You wrote a small FeeCalculator helper that is neither a service, a repository nor a controller, and you want Spring to create it and inject it elsewhere. Which annotation goes on the class?
- explanation: It is the base stereotype; @Service, @Repository and @Controller are special cases of it.

## bean

- lesson: 2.2
- answer: `@Bean`
- v1: Goes on a factory method inside a config class; whatever object the method returns is registered in the Spring container.
- v2: You need a Clock, a JDK class you can't annotate, to be injectable, so you write a method that returns Clock.systemUTC(). Which annotation goes on that method?
- explanation: Use it for objects you create yourself, especially third-party classes you can't put @Component on.

## configuration

- lesson: 2.2
- answer: `@Configuration`
- v1: Marks a class as a source of bean definitions: a class of factory methods that Spring calls through a proxy, so each method keeps returning the same shared instance.
- v2: You want one class, AppConfig, to hold your @Bean methods for Clock and ObjectMapper. Which annotation goes on AppConfig?
- explanation: Its @Bean methods are proxied, so one @Bean method calling another still gets the single shared instance.

## autowired

- lesson: 2.3
- answer: `@Autowired`
- v1: The annotation that asks Spring to inject a dependency; on a class's only constructor it is optional, which is why modern code rarely writes it.
- v2: An old tutorial puts it on a private AccountRepository field so Spring fills the field in (field injection). The course prefers constructor injection. Which annotation is the tutorial using?
- explanation: With one constructor Spring injects automatically; on fields it hides dependencies and makes unit tests harder.

## qualifier

- lesson: 2.3
- answer: `@Qualifier`
- v1: Picks one specific bean by its name when several beans of the same type could be injected.
- v2: You have two NotificationSender beans, emailSender and smsSender, and one constructor parameter must get smsSender by name. Which annotation goes on that parameter?
- explanation: It is the precise choice at the injection point, and it wins over @Primary.

## primary

- lesson: 2.3
- answer: `@Primary`
- v1: Marks one bean as the default choice when several beans of the same type exist and the injection point doesn't say which one it wants.
- v2: Most classes should get the email NotificationSender unless they ask for another one. Which annotation on the email bean makes it the default?
- explanation: It sets an app-wide default; a @Qualifier at the injection point still overrides it.

## conditional-on-missing-bean

- lesson: 2.5
- answer: `@ConditionalOnMissingBean`
- v1: An auto-configuration condition that creates a default bean only if the application hasn't already defined one of that type.
- v2: Boot's auto-configuration offers a default ObjectMapper but backs off the moment you declare your own. Which condition annotation makes it back off?
- explanation: It is why your own beans always win over Boot's defaults.

## profile

- lesson: 2.6
- answer: `@Profile`
- v1: Makes a bean or a config class exist only when a named environment, such as dev or prod, is switched on.
- v2: A FakeSmsSender should only be created on your laptop, never in production. Which annotation, given "dev", limits the bean to that environment?
- explanation: Environments are switched on with spring.profiles.active; application-dev.yml is only read for that environment too.

## value

- lesson: 2.6
- answer: `@Value`
- v1: Injects one single setting into a field or constructor parameter using a ${...} placeholder, with an optional default after a colon.
- v2: You need just one property, bank.transfer.max-amount, in TransferService and don't want a whole settings class. Which annotation with a ${...} placeholder goes on the parameter?
- explanation: Fine for one or two keys; for a group of related settings prefer @ConfigurationProperties.

## configuration-properties

- lesson: 2.6
- answer: `@ConfigurationProperties`
- v1: Binds a whole group of settings under one prefix, like bank.transfer, onto a typed record or class that can also be validated.
- v2: You have five settings under bank.transfer.* and want them in one typed record with validation instead of five @Value fields. Which annotation goes on the record?
- explanation: Typed, grouped and validated settings; register them with @ConfigurationPropertiesScan or @EnableConfigurationProperties.
