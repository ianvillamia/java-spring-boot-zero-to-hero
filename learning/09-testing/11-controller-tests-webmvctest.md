# 9.11 Controller tests with @WebMvcTest

> Builds on: [9.10 Mockito deeper](10-mockito-deeper.md), the `AccountControllerTest` in [6.3 Testing](../06-mid-level/03-testing.md), [3.8 Error handling](../03-fundamentals/08-error-handling.md), and [6.2 Spring Security basics](../06-mid-level/02-spring-security-basics.md). Lesson 6.3 introduced the web slice with `AccountController`. This lesson follows one HTTP request through the slice step by step, then tests `TransferController` fully: the success JSON, validation errors, malformed JSON, 404, 422, the `problem+json` content type, and the security rules.

## 1. What it is

A **controller test** checks the web layer the way a client sees it: a URL, an HTTP method, a JSON body, and the status code and JSON that come back.

The tools:

- **`@WebMvcTest(TransferController.class)`** starts a **slice** of Spring: only the parts needed to handle web requests for that controller. No services, no repositories, no database.
- **MockMvc** sends fake HTTP requests through Spring MVC, without starting a real server or opening a network port.
- **`@MockitoBean`** creates a Mockito mock and registers it as a bean in the test's Spring context, replacing the real one. It replaces `@MockBean`, which was removed in Spring Boot 4 (lesson [1.4](../01-history-and-why/04-where-things-stand-today.md)).

## 2. Why it matters

`TransferController` has only three lines of logic: receive, call the service, return. A unit test that calls `controller.transfer(request)` directly would prove almost nothing, because the real work happens **around** the method, in Spring:

- Does `POST /api/transfers` reach this method at all?
- Does the JSON `{"fromAccountId": 1, ...}` turn into a `TransferRequest`?
- Does `@Valid` reject a negative amount **before** the service is called?
- Does `GlobalExceptionHandler` turn `AccountNotFoundException` into a 404 `ProblemDetail`?
- Is the response JSON named `completedAt`, and is the time written as ISO-8601 text?
- Do the security rules let a customer in and keep an anonymous caller out?

Any of these can break while every service test stays green. A front end depends on every one of them.

## 3. How it works

### 3.1 What `@WebMvcTest` loads

`@WebMvcTest` builds a small `ApplicationContext` (lesson [2.1](../02-spring-core/01-inversion-of-control-and-application-context.md)) containing:

- the controller you named (`TransferController`);
- `@RestControllerAdvice` classes, so `GlobalExceptionHandler` is there;
- Spring MVC's own machinery, Jackson for JSON, and validation;
- Spring Security's filters, and a `MockMvc` bean.

It does **not** load `@Service`, `@Repository`, or other `@Component` beans. `TransferController` needs a `TransferService` in its constructor, so the test must supply one: that's the `@MockitoBean`.

In Boot 4, `@WebMvcTest` comes from the `spring-boot-starter-webmvc-test` starter (lesson 6.3).

### 3.2 One request through MockMvc, step by step

```java
mockMvc.perform(post("/api/transfers")
        .contentType(MediaType.APPLICATION_JSON)
        .content("{\"fromAccountId\": 1, \"toAccountId\": 2, \"amount\": 50.00}"));
```

1. **Build the request.** `post(...)` creates a fake `HttpServletRequest` object in memory with the method, URL, headers, and body. No network is involved.
2. **Run the filters.** The request goes through the same servlet **filters** a real request would, including Spring Security's filter chain (lesson 6.2). This is where a missing token gets a 401.
3. **Find the handler.** The `DispatcherServlet` (Spring MVC's front controller) looks up which controller method matches `POST /api/transfers`.
4. **Read the body.** Jackson converts the JSON into a `TransferRequest` (lesson [4.3](../04-common-libraries/03-jackson.md)). Broken JSON fails here with `HttpMessageNotReadableException`.
5. **Validate.** Because of `@Valid`, Hibernate Validator checks `@NotNull`, `@Positive`, and `@DifferentAccounts`. A failure throws `MethodArgumentNotValidException`, and the controller method is **never called**.
6. **Call the controller**, which calls the mocked `TransferService`. The mock returns whatever the test stubbed, or throws what the test told it to.
7. **Handle exceptions.** If anything threw, Spring asks `GlobalExceptionHandler` for a matching `@ExceptionHandler` and turns the result into a `ProblemDetail` with the `application/problem+json` content type.
8. **Write the response.** Jackson writes the return value as JSON into a fake response object.
9. **Return a `ResultActions`.** The test uses it to check the status, headers, and body.

Every step except the service is real. That's exactly the layer under test.

### 3.3 Security in a slice test

`@WebMvcTest` turns on Spring Security, but whether **your** `SecurityConfig` is used depends on what the slice scans. To test the bank's real rules, import it explicitly with `@Import(SecurityConfig.class)`. Without your config, Boot's default security applies, with different rules: for example, CSRF protection stays on, so a `POST` without a CSRF token is refused, which is not what the real app does.

With `SecurityConfig` loaded, two more things are needed:

- **A user with the right role.** `.with(jwt())` from Spring Security's test support attaches an already-verified JWT user to the request, skipping the real token check. By default, that user only has the authority `SCOPE_read`. The bank's rule is `/api/**` needs role `CUSTOMER` or `ADMIN` (authority `ROLE_CUSTOMER` or `ROLE_ADMIN`), so add it: `.with(jwt().authorities(new SimpleGrantedAuthority("ROLE_CUSTOMER")))`.
- **A `JwtDecoder` bean.** `SecurityConfig` turns on the OAuth2 resource server, which needs a `JwtDecoder` to check real tokens against the identity provider. `jwt()` skips decoding entirely, so a `@MockitoBean JwtDecoder` is enough, and the test never depends on reaching the identity provider.

### 3.4 Checking the response

`ResultActions.andExpect(...)` takes **result matchers**:

- `status().isOk()`, `status().isBadRequest()`, `status().isNotFound()`, or `status().is(422)` for any code.
- `content().contentType(MediaType.APPLICATION_PROBLEM_JSON)` for the content type.
- `jsonPath("$.amount").value(50.00)` to check one JSON field. **JsonPath** is a small language for pointing at parts of a JSON document: `$` is the root, `$.errors[0].field` is the `field` of the first item in the `errors` list.

To keep Arrange, Act, Assert clear, save the `ResultActions` in the Act step and call `andExpect` in the Assert step.

### 3.5 `MockMvcTester`: an AssertJ style

Spring Framework 6.2 added **`MockMvcTester`**, which lets you check MockMvc results with AssertJ instead of result matchers. Spring Boot provides one in `@WebMvcTest` when AssertJ is on the classpath:

```java
@Autowired MockMvcTester mvc;

// Act
MvcTestResult result = mvc.post().uri("/api/transfers")
        .with(customer())
        .contentType(MediaType.APPLICATION_JSON)
        .content(validBody)
        .exchange();

// Assert
assertThat(result).hasStatusOk();
```

It tests exactly the same things. This lesson uses classic `MockMvc` to match lesson 6.3; pick one style per project.

## 4. Banking example

```java
package com.example.bank.transfer;

import com.example.bank.account.AccountNotFoundException;
import com.example.bank.account.InsufficientFundsException;
import com.example.bank.config.SecurityConfig;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
// plus the @WebMvcTest import from spring-boot-starter-webmvc-test

import java.math.BigDecimal;
import java.time.Instant;

import static org.hamcrest.Matchers.hasSize;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@WebMvcTest(TransferController.class)
@Import(SecurityConfig.class)
class TransferControllerTest {

    private static final String VALID_BODY =
            "{\"fromAccountId\": 1, \"toAccountId\": 2, \"amount\": 50.00}";

    @Autowired MockMvc mockMvc;

    @MockitoBean TransferService transferService;
    @MockitoBean JwtDecoder jwtDecoder;   // jwt() below skips decoding, so a mock is enough

    private static RequestPostProcessor customer() {
        return jwt().authorities(new SimpleGrantedAuthority("ROLE_CUSTOMER"));
    }

    private ResultActions postTransfer(String body) throws Exception {
        return mockMvc.perform(post("/api/transfers")
                .with(customer())
                .contentType(MediaType.APPLICATION_JSON)
                .content(body));
    }

    @Test
    void validTransferReturns200WithTheResultAsJson() throws Exception {
        // Arrange
        when(transferService.transfer(any())).thenReturn(new TransferResponse(
                1L, 2L, new BigDecimal("50.00"), Instant.parse("2026-03-01T10:00:00Z")));

        // Act
        ResultActions result = postTransfer(VALID_BODY);

        // Assert
        result.andExpect(status().isOk())
              .andExpect(jsonPath("$.fromAccountId").value(1))
              .andExpect(jsonPath("$.toAccountId").value(2))
              .andExpect(jsonPath("$.amount").value(50.00))
              .andExpect(jsonPath("$.completedAt").value("2026-03-01T10:00:00Z"));
    }

    @Test
    void negativeAmountReturns400AndNeverReachesTheService() throws Exception {
        // Arrange
        String body = "{\"fromAccountId\": 1, \"toAccountId\": 2, \"amount\": -5}";

        // Act
        ResultActions result = postTransfer(body);

        // Assert
        result.andExpect(status().isBadRequest())
              .andExpect(content().contentType(MediaType.APPLICATION_PROBLEM_JSON))
              .andExpect(jsonPath("$.title").value("Validation failed"))
              .andExpect(jsonPath("$.errors", hasSize(1)))
              .andExpect(jsonPath("$.errors[0].field").value("amount"));
        verifyNoInteractions(transferService);
    }

    @Test
    void sameFromAndToAccountReturns400() throws Exception {
        // Arrange
        String body = "{\"fromAccountId\": 1, \"toAccountId\": 1, \"amount\": 50.00}";

        // Act
        ResultActions result = postTransfer(body);

        // Assert
        result.andExpect(status().isBadRequest())
              .andExpect(jsonPath("$.errors[0].field").value("transferRequest"));
        verifyNoInteractions(transferService);
    }

    @Test
    void brokenJsonReturns400() throws Exception {
        // Arrange
        String body = "{\"fromAccountId\": 1, ";

        // Act
        ResultActions result = postTransfer(body);

        // Assert
        result.andExpect(status().isBadRequest())
              .andExpect(jsonPath("$.title").value("Malformed request"));
        verifyNoInteractions(transferService);
    }

    @Test
    void unknownAccountReturns404ProblemDetail() throws Exception {
        // Arrange
        when(transferService.transfer(any())).thenThrow(new AccountNotFoundException(99L));

        // Act
        ResultActions result = postTransfer(VALID_BODY);

        // Assert
        result.andExpect(status().isNotFound())
              .andExpect(content().contentType(MediaType.APPLICATION_PROBLEM_JSON))
              .andExpect(jsonPath("$.status").value(404))
              .andExpect(jsonPath("$.detail").value("Account 99 was not found"));
    }

    @Test
    void notEnoughMoneyReturns422() throws Exception {
        // Arrange
        when(transferService.transfer(any())).thenThrow(
                new InsufficientFundsException("Account ACC-1001 has insufficient funds"));

        // Act
        ResultActions result = postTransfer(VALID_BODY);

        // Assert
        result.andExpect(status().is(422))
              .andExpect(jsonPath("$.title").value("Insufficient funds"));
    }

    @Test
    void requestWithoutATokenReturns401() throws Exception {
        // Arrange: no .with(customer()) on this request

        // Act
        ResultActions result = mockMvc.perform(post("/api/transfers")
                .contentType(MediaType.APPLICATION_JSON)
                .content(VALID_BODY));

        // Assert
        result.andExpect(status().isUnauthorized());
        verifyNoInteractions(transferService);
    }
}
```

What these tests prove, and how:

- **The success test** proves the URL mapping, JSON reading, and JSON writing. `completedAt` arriving as `"2026-03-01T10:00:00Z"` proves the `Instant` is written as ISO-8601 text (lesson 4.3). The service is stubbed with `any()`, because the JSON-to-`TransferRequest` conversion is part of what's being tested, and the response checks it.
- **The three 400 tests** prove each rejection happens **before** the service: `verifyNoInteractions(transferService)` is the proof. They check the `field`, not the `message`: Hibernate Validator's default messages follow the machine's language setting, so a test checking "must be greater than 0" could fail on a computer set to another language.
- **The global error** from `@DifferentAccounts` appears under the object name `transferRequest`, exactly as lesson 3.8's handler builds it.
- **The 404 and 422 tests** prove `GlobalExceptionHandler`'s mapping, its `ProblemDetail` shape, and the `application/problem+json` content type. The service is told to throw, so these tests don't care *why* the account is missing; `TransferService`'s own tests cover that.
- **The 401 test** proves the security rules are active in this slice.

**What a controller test can reveal.** `TransferService` throws `IllegalArgumentException` for an amount above the transfer limit (lesson [5.3](../05-data/03-transactions.md)). `GlobalExceptionHandler` from lesson 3.8 has no handler for `IllegalArgumentException`, so it falls through to the catch-all and becomes a **500** "Something went wrong". A controller test that stubs the service to throw `IllegalArgumentException("Amount is above the transfer limit")` and expects a 400 or 422 would fail, and show that the limit error needs its own exception and handler. This is the kind of gap that service tests can't see.

## 5. Common beginner mistakes

- **Forgetting the `@MockitoBean`** for the controller's dependencies. The context fails to start, because nothing provides `TransferService`.
- **Using plain `.with(jwt())` against the real rules.** The default user only has `SCOPE_read`, so the bank's role rule returns 403. Give it `ROLE_CUSTOMER`.
- **Testing without the real `SecurityConfig`.** Boot's default security behaves differently, for example keeping CSRF on. Import your config so you test the real rules.
- **Checking validation messages instead of fields.** Default messages depend on the machine's language. Check `field`, or set your own messages.
- **Putting business logic checks in controller tests.** Whether 500.00 is too much for a balance of 200.00 is `Account`'s job, tested in unit tests. Controller tests check HTTP: status, JSON, and mapping.
- **Stubbing with exact `BigDecimal` values from JSON.** `50.00` in JSON becomes `new BigDecimal("50.00")`; a stub for `new BigDecimal("50")` won't match (lesson 9.8). Use `any()` or the same scale.
- **Forgetting `throws Exception`.** `perform` declares a checked exception, so every MockMvc test method needs it.

## 6. Interview corner

### Q1. What does `@WebMvcTest` load, and why use it instead of `@SpringBootTest`?
- **What it is:** A slice with the named controller, `@RestControllerAdvice` classes, Spring MVC, Jackson, validation, and security filters; no services, repositories, or database.
- **The goal:** Test the HTTP layer quickly, with the services mocked.
- **Banking example:** `TransferControllerTest` checks status codes, JSON fields, and validation for `POST /api/transfers` with a mocked `TransferService`.

### Q2. What is MockMvc, and does it start a server?
- **What it is:** A tool that builds fake request and response objects in memory and passes them through the real filters, `DispatcherServlet`, and controllers. It doesn't start a server or open a port.
- **The goal:** Test the full Spring MVC path, fast.
- **Banking example:** A malformed body fails in Jackson, a negative amount fails in validation, and an `AccountNotFoundException` becomes a 404 `ProblemDetail`, all inside MockMvc.

### Q3. What is `@MockitoBean`?
- **What it is:** An annotation that creates a Mockito mock and registers it as a bean in the Spring test context, replacing the real bean. It replaces `@MockBean`, removed in Spring Boot 4.
- **The goal:** Supply the controller's dependencies without loading the service layer.
- **Banking example:** `@MockitoBean TransferService` lets the real `TransferController` run, with the test deciding what the service returns or throws.

### Q4. How do you test secured endpoints in a slice test?
- **What it is:** Load the real `SecurityConfig` with `@Import`, and attach a test user with `.with(jwt().authorities(...))` from Spring Security's test support.
- **The goal:** Test the real access rules without a real identity provider.
- **Banking example:** A request with `ROLE_CUSTOMER` reaches `TransferController`; one without a token gets a 401 and never reaches the service.

## 7. Quick recap

- `@WebMvcTest(TransferController.class)` loads only the web layer; mock the service with `@MockitoBean`.
- MockMvc runs the real filters, JSON reading, validation, controller, exception handler, and JSON writing, without a server.
- Import `SecurityConfig`, mock the `JwtDecoder`, and give the `jwt()` user a role.
- Check status, content type, and JSON fields; check validation `field`s, not messages; use `verifyNoInteractions` to prove rejections happen before the service.
- Controller tests reveal HTTP gaps, like an exception with no handler that becomes a 500.

## 8. Next up

The controller is tested with the service mocked, and the service with the repositories mocked. Nothing has checked the repositories' queries yet. [9.12 Repository tests with @DataJpaTest](12-repository-tests-datajpatest.md) runs them against real PostgreSQL.
