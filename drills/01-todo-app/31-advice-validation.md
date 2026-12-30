---
id: todo-31-advice-validation
title: "@RestControllerAdvice: 400 with field messages"
track: 01-todo-app
order: 31
---

## Task

Add a handler to GlobalExceptionHandler for request bodies that fail @Valid. Answer 400 with a problem detail body whose "errors" property maps each invalid field to its message.

## Hint

@ExceptionHandler for MethodArgumentNotValidException, the field errors of its binding result, and setProperty on the ProblemDetail.

## Answer

```java
@ExceptionHandler(MethodArgumentNotValidException.class)
public ProblemDetail handleValidation(MethodArgumentNotValidException ex) {
    Map<String, String> errors = new LinkedHashMap<>();
    for (FieldError error : ex.getBindingResult().getFieldErrors()) {
        errors.put(error.getField(), error.getDefaultMessage());
    }
    ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, "Validation failed");
    problem.setProperty("errors", errors);
    return problem;
}
```

## Blanks

- `MethodArgumentNotValidException.class`
- `FieldError`
- `getBindingResult().getFieldErrors()`
- `HttpStatus.BAD_REQUEST`
- `setProperty`
