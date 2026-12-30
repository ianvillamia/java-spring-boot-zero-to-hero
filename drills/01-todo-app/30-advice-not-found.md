---
id: todo-30-advice-not-found
title: "@RestControllerAdvice: 404"
track: 01-todo-app
order: 30
---

## Task

Write GlobalExceptionHandler in package com.example.todo.common. Every TodoNotFoundException becomes a 404 response with a problem detail body (RFC 9457) that carries the exception message.

## Hint

@RestControllerAdvice on the class, @ExceptionHandler for the exception, and ProblemDetail.forStatusAndDetail with NOT_FOUND.

## Answer

```java
package com.example.todo.common;

import com.example.todo.todo.TodoNotFoundException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

@RestControllerAdvice
public class GlobalExceptionHandler {

    @ExceptionHandler(TodoNotFoundException.class)
    public ProblemDetail handleNotFound(TodoNotFoundException ex) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, ex.getMessage());
    }
}
```

## Blanks

- `@RestControllerAdvice`
- `@ExceptionHandler(TodoNotFoundException.class)`
- `ProblemDetail.forStatusAndDetail`
- `HttpStatus.NOT_FOUND`
