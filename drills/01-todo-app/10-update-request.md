---
id: todo-10-update-request
title: UpdateTodoRequest record
track: 01-todo-app
order: 10
---

## Task

Write the request record for replacing a todo with PUT. It has the same title and due date rules as the create request, plus a done flag that must be sent.

## Hint

The create request's constraints again, plus a not-null check on a wrapper Boolean so a missing done is rejected.

## Answer

```java
public record UpdateTodoRequest(
        @NotBlank @Size(max = 100) String title,
        @NotNull Boolean done,
        @FutureOrPresent LocalDate dueDate) {
}
```

## Blanks

- `@NotBlank`
- `@Size(max = 100)`
- `@NotNull Boolean`
- `@FutureOrPresent`
