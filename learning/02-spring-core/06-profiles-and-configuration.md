# 2.6 Profiles and configuration

> Builds on: [2.5 How auto-configuration decides what to create](05-how-auto-configuration-works.md). Auto-configuration reads settings like `spring.datasource.url`. This lesson explains where those settings come from, how to read your own settings into a `BankProperties` record, and how one app can run with different settings on your laptop and in production.

## 1. What it is

**Configuration** means the settings your app reads when it starts: the database address, the server port, the bank's transfer limit. They live **outside** your Java code, so you can change them without changing or recompiling the code.

A few terms:

- A **property** is one setting: a name and a value, like `bank.currency` = `USD`.
- A **property source** is one place properties come from: the `application.yml` file, an environment variable, a command-line argument, and so on.
- The **Environment** is Spring's object that collects all property sources and answers "what is the value of `bank.currency`?" (you met it in lesson [2.1](01-inversion-of-control-and-application-context.md)).
- A **profile** is a named set of settings, like `dev` or `prod`. When a profile is **active**, its settings are added on top of the normal ones.

Spring Boot gives you two main ways to read your own settings in code:

- `@Value("${bank.currency}")` reads one value into one field or parameter.
- `@ConfigurationProperties(prefix = "bank")` reads a whole group of settings into one object, like our `BankProperties` record.

## 2. Why it matters

The banking app runs in several places:

- On your laptop, against a local PostgreSQL with a test password.
- In automated tests, against a throwaway database.
- In production, against the real database, with a real password that only the server knows.

The code is the same everywhere. Only the settings change. If the database URL were written inside a Java class, you would need a different build for each place, and the production password would end up in the source code where everyone can read it.

The bank also has business settings: the currency, the maximum transfer amount, the daily withdrawal limit. These change more often than the code. Putting them in configuration means a limit change is a settings change, not a new release.

Without a clear system you get settings scattered across many `@Value` strings, typos that only fail in production, and secrets committed to Git. Profiles and `@ConfigurationProperties` fix all three.

## 3. How it works

### 3.1 application.yml

`src/main/resources/application.yml` is the main settings file. **YAML** is a text format that uses indentation to show structure. These two forms mean the same thing:

```yaml
bank:
  currency: USD
  max-transfer-amount: 10000.00
```

```properties
bank.currency=USD
bank.max-transfer-amount=10000.00
```

The second form is the older `application.properties` format. This course uses `application.yml`. Don't keep both files with the same settings: it gets confusing fast.

### 3.2 Where settings come from, and who wins

Spring Boot reads settings from many property sources. When the same property is set in more than one place, the source with the **higher priority wins**. A simplified list, from highest priority to lowest:

1. **Command-line arguments**: `java -jar bank-app.jar --server.port=9090`
2. **Operating system environment variables**: `SERVER_PORT=9090`
3. **Profile-specific files**: `application-prod.yml` (only when the `prod` profile is active)
4. **The main file**: `application.yml`

(The real list is longer. It also includes things like settings for tests and files placed next to the jar. These four are the ones you'll use every day.)

What happens at startup, step by step:

1. `SpringApplication.run` creates the Environment (lesson [3.2](../03-fundamentals/02-main-class-and-springbootapplication.md) shows the startup steps).
2. It adds the command-line arguments and the environment variables as property sources.
3. It works out which profiles are active (section 3.4).
4. It loads `application.yml`, then `application-{profile}.yml` for each active profile. Profile files are placed above the main file in priority.
5. From now on, every question like "what is `spring.datasource.url`?" goes through the sources in priority order. The first source that has the value answers.

This is what lets one jar run anywhere: the file holds safe defaults, and each server overrides what it needs with environment variables.

### 3.3 Environment variable names (relaxed binding)

Environment variables can't contain dots or dashes on most systems. So Spring Boot uses **relaxed binding**: it accepts several spellings of the same property name. For environment variables the rule is:

1. Replace dots (`.`) with underscores (`_`).
2. Remove dashes (`-`).
3. Write everything in upper case.

| Property | Environment variable |
|---|---|
| `server.port` | `SERVER_PORT` |
| `spring.datasource.url` | `SPRING_DATASOURCE_URL` |
| `bank.max-transfer-amount` | `BANK_MAXTRANSFERAMOUNT` |

In YAML, use **kebab case** (lower case with dashes, like `max-transfer-amount`). Spring matches it to the Java field `maxTransferAmount`.

### 3.4 Profiles

A profile lets you group settings that belong together. The banking app uses three:

- `dev`: your laptop.
- `test`: automated tests.
- `prod`: the real servers.

**How to create a profile**

You don't need to register a profile name anywhere. Spring Boot knows a profile exists the moment you create settings for it, in one of two ways:

1. **Create a separate file (most common).** Add a file named `application-<name>.yml` in `src/main/resources/` — for example `application-dev.yml`, `application-test.yml`, or `application-prod.yml`. Put only the keys you want to override; everything else still comes from `application.yml`.
2. **Add a section inside `application.yml`.** In YAML, `---` starts a new document, and `spring.config.activate.on-profile` names the profile it belongs to:

```yaml
bank:
  currency: USD
---
spring:
  config:
    activate:
      on-profile: dev
logging:
  level:
    com.example.bank: DEBUG
```

Separate files are easier to read once there are more than a few lines per profile.

**How to activate a profile**

Once the profile exists, tell Spring Boot which one to load on top of `application.yml`:

- In an environment variable: `SPRING_PROFILES_ACTIVE=prod`
- On the command line: `java -jar bank-app.jar --spring.profiles.active=prod`
- In your IDE's run settings, the same way.

You can activate several at once, separated by commas: `prod,eu`. If no profile is active, Spring uses the profile named `default`. You can change that fallback with `spring.profiles.default: dev`, which is handy so a developer who forgets to set a profile still gets laptop settings.

**`@Profile` on beans.** A profile can also switch whole beans on or off. A bean marked `@Profile("dev")` is only created when `dev` is active. `@Profile("!prod")` means "any time `prod` is not active".

### 3.5 Placeholders and secrets

Inside YAML, `${...}` is a **placeholder**: "put the value of this other property here".

```yaml
spring:
  datasource:
    password: ${DB_PASSWORD}
```

At startup Spring looks up `DB_PASSWORD` through the same property sources, usually finding it in an environment variable set on the server. If nothing provides it, startup fails with a clear message, which is better than running with no password.

You can give a fallback after a colon: `${BANK_CURRENCY:USD}` means "use `BANK_CURRENCY` if it exists, otherwise `USD`". Never use a fallback for a password. A real password in a default would end up in Git.

**Rule:** settings that are the same everywhere go in `application.yml`. Settings that change per place go in profile files. **Secrets** (passwords, API keys) never go in any file in Git. They arrive through environment variables or a secret store at runtime.

### 3.6 Reading settings with @Value

`@Value` reads one property into a field or a constructor parameter:

```java
public AccountService(AccountRepository accountRepository,
                      @Value("${bank.currency}") String currency) { ... }
```

It's fine for one or two values. But with many settings, it has problems: the property name is a plain string, so a typo only fails at startup (or worse, matches a default), the same string gets copied into several classes, and there is no single place that lists all of the bank's settings.

### 3.7 Reading settings with @ConfigurationProperties

`@ConfigurationProperties` binds a whole group of settings to one object. **Binding** means "copy the values from the settings into the object's fields, converting types on the way".

```java
@ConfigurationProperties(prefix = "bank")
public record BankProperties(String currency,
                             BigDecimal maxTransferAmount,
                             BigDecimal dailyWithdrawalLimit) {
}
```

A `@ConfigurationProperties` class has to be registered once. The usual way is to add `@ConfigurationPropertiesScan` next to `@SpringBootApplication` on the main class:

```java
@SpringBootApplication
@ConfigurationPropertiesScan
public class BankApplication { ... }
```

What happens at startup, step by step:

1. `@ConfigurationPropertiesScan` on the main class finds `BankProperties`. (Normal component scanning does not pick it up.)
2. Spring looks for every property that starts with `bank.`.
3. It matches each one to a record component: `bank.max-transfer-amount` → `maxTransferAmount`.
4. It converts each text value to the right Java type: `"10000.00"` → `BigDecimal`.
5. It calls the record's constructor with the converted values. This is called **constructor binding**, and records always use it.
6. The finished `BankProperties` becomes a bean. Any class can ask for it in its constructor.

Because it's a record, the values can't change after startup. Every request sees the same settings, which also makes it safe to share between threads.

**Defaults.** If a setting is missing, the component is `null`. To give a default, use `@DefaultValue`:

```java
public record BankProperties(@DefaultValue("USD") String currency, ...) { }
```

**Checking settings at startup.** Add `@Validated` and constraint annotations (lesson [3.7](../03-fundamentals/07-validation.md) explains them) so the app refuses to start with bad settings:

```java
@Validated
@ConfigurationProperties(prefix = "bank")
public record BankProperties(@NotBlank String currency,
                             @NotNull @Positive BigDecimal maxTransferAmount,
                             @NotNull @Positive BigDecimal dailyWithdrawalLimit) {
}
```

Failing at startup is much better than failing during the first transfer at 3 a.m.

## 4. Banking example

**`application.yml`** (shared by every profile):

```yaml
spring:
  application:
    name: bank
  profiles:
    default: dev
  datasource:
    username: bank_app
    password: ${DB_PASSWORD}

bank:
  currency: USD
  max-transfer-amount: 10000.00
  daily-withdrawal-limit: 2000.00
```

**`application-dev.yml`** (your laptop):

```yaml
spring:
  datasource:
    url: jdbc:postgresql://localhost:5432/bank

logging:
  level:
    com.example.bank: DEBUG
```

**`application-prod.yml`** (the real servers):

```yaml
spring:
  datasource:
    url: ${DB_URL}

bank:
  max-transfer-amount: 25000.00
```

**On the production server**, the operations team sets:

```
SPRING_PROFILES_ACTIVE=prod
DB_URL=jdbc:postgresql://db.internal:5432/bank
DB_PASSWORD=(set by the server, never written down in Git)
```

What the app ends up with in production:

| Property | Value | Came from |
|---|---|---|
| `spring.datasource.url` | `jdbc:postgresql://db.internal:5432/bank` | `application-prod.yml`, filled from `DB_URL` |
| `spring.datasource.password` | the real password | `application.yml`, filled from `DB_PASSWORD` |
| `bank.currency` | `USD` | `application.yml` |
| `bank.max-transfer-amount` | `25000.00` | `application-prod.yml` overrides the main file |

**Using `BankProperties` in a service.** `TransferService` asks for it like any other bean (the full class is in lesson [5.3](../05-data/03-transactions.md)):

```java
@Service
public class TransferService {

    private final AccountRepository accountRepository;
    private final BankProperties bankProperties;

    public TransferService(AccountRepository accountRepository,
                           BankProperties bankProperties) {
        this.accountRepository = accountRepository;
        this.bankProperties = bankProperties;
    }

    public TransferResponse transfer(TransferRequest request) {
        if (request.amount().compareTo(bankProperties.maxTransferAmount()) > 0) {
            throw new IllegalArgumentException("Amount is above the transfer limit");
        }
        // ... move the money ...
    }
}
```

No string names, no typos: the compiler checks `bankProperties.maxTransferAmount()`.

**A bean only for `dev`.** On a laptop it's handy to start with a few sample customers. A `CommandLineRunner` (code Spring runs once after startup) marked `@Profile("dev")` does that, and it can never run in production:

```java
@Component
@Profile("dev")
public class DevDataLoader implements CommandLineRunner {

    private final CustomerRepository customerRepository;
    private final Clock clock;

    public DevDataLoader(CustomerRepository customerRepository, Clock clock) {
        this.customerRepository = customerRepository;
        this.clock = clock;
    }

    @Override
    public void run(String... args) {
        if (customerRepository.count() == 0) {
            customerRepository.save(new Customer("Customer One", "one@example.com", Instant.now(clock)));
        }
    }
}
```

## 5. Common beginner mistakes

- **Putting passwords in `application.yml`.** Anything in the file ends up in Git and in the jar. Use `${DB_PASSWORD}` and set the real value on the server.
- **Forgetting to activate the profile.** You write `application-prod.yml`, but the server never sets `SPRING_PROFILES_ACTIVE=prod`, so the production settings are silently ignored. Check the startup log: Spring prints the active profiles.
- **Writing environment variables with dashes or dots.** `BANK_MAX-TRANSFER-AMOUNT` doesn't work. Use `BANK_MAXTRANSFERAMOUNT`.
- **Bad indentation in YAML.** YAML uses spaces, and a wrong indent moves a setting under the wrong parent. Tabs are not allowed.
- **Copying `@Value("${bank.max-transfer-amount}")` into many classes.** Group related settings in a `@ConfigurationProperties` record and inject that.
- **Forgetting to register the `@ConfigurationProperties` class.** Without `@ConfigurationPropertiesScan` (or `@EnableConfigurationProperties`), the record is never created, and injecting it fails with "no qualifying bean".
- **Using profiles for business logic.** `if (profile == "prod")` inside a service is a smell. Profiles should change settings and pick beans, not change rules.

## 6. Interview corner

### Q1. In what order does Spring Boot read configuration?
- **What it is:** Spring Boot reads settings from many property sources and higher-priority sources win. Command-line arguments beat environment variables, which beat profile-specific files, which beat `application.yml`.
- **The goal:** Ship one jar with safe defaults, and let each environment override only what it needs.
- **Banking example:** `application.yml` sets `bank.max-transfer-amount: 10000.00`; `application-prod.yml` raises it to `25000.00` in production; a support engineer could test a different value on one server with `--bank.max-transfer-amount=500`.

### Q2. What is a profile, and how do you activate one?
- **What it is:** A named set of settings and beans, such as `dev` or `prod`. You activate it with `spring.profiles.active`, usually through the `SPRING_PROFILES_ACTIVE` environment variable.
- **The goal:** Run the same code with different settings in different places.
- **Banking example:** With `prod` active, the app uses the production database URL from `application-prod.yml`, and the `@Profile("dev")` `DevDataLoader` bean is not created.

### Q3. @Value or @ConfigurationProperties?
- **What it is:** `@Value` injects one property by its string name. `@ConfigurationProperties` binds a group of properties with a common prefix into a typed object.
- **The goal:** Use `@ConfigurationProperties` for anything more than one or two values: it's type-safe, can be validated at startup, and lists all settings in one place.
- **Banking example:** `BankProperties` holds `currency`, `maxTransferAmount` and `dailyWithdrawalLimit`. With `@Validated` and `@NotNull @Positive`, the app won't start if the transfer limit is missing.

### Q4. How do you keep secrets out of the code?
- **What it is:** Use placeholders like `${DB_PASSWORD}` in the YAML file and provide the real value at runtime through an environment variable or a secret store.
- **The goal:** Nothing secret is stored in Git or inside the jar.
- **Banking example:** `spring.datasource.password: ${DB_PASSWORD}` is safe to commit. Only the production server knows the value.

## 7. Quick recap

- Settings live outside the code, in property sources; higher-priority sources win (command line > environment variables > profile files > `application.yml`).
- Profiles (`dev`, `test`, `prod`) add settings and switch beans on or off with `@Profile`.
- Environment variables use upper case and underscores: `bank.max-transfer-amount` → `BANK_MAXTRANSFERAMOUNT`.
- `@ConfigurationProperties` binds a group of settings into a typed record like `BankProperties`; add `@Validated` to fail fast.
- Secrets go in environment variables or a secret store, never in files in Git.

## 8. Next up

You've now seen how Spring creates beans and feeds them settings. [3.1 Spring Initializr and common starters](../03-fundamentals/01-spring-initializr-and-common-starters.md) starts Part 3 by generating a real project and choosing its starters. Then [3.2 The main class and @SpringBootApplication](../03-fundamentals/02-main-class-and-springbootapplication.md) shows the small class that starts all of it.
