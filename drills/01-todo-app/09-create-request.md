---
id: todo-09-create-request
title: CreateTodoRequest record
track: 01-todo-app
order: 9
---

## Task

Write the request record for creating a todo. The title must not be blank and is at most 100 characters; the due date is optional but cannot be in the past.

## Hint

A record whose components carry jakarta.validation constraints: not blank, a size with a max, and future-or-present.

## Answer

```java
package com.example.todo.todo;

import jakarta.validation.constraints.FutureOrPresent;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;

public record CreateTodoRequest(
        @NotBlank @Size(max = 100) String title,
        @FutureOrPresent LocalDate dueDate) {
}
```

## Blanks

- `record`
- `@NotBlank`
- `@Size(max = 100)`
- `@FutureOrPresent`
