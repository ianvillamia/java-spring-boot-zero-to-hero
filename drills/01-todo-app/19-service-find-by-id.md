---
id: todo-19-service-find-by-id
title: "Service: find by id"
track: 01-todo-app
order: 19
---

## Task

Write the service method that finds a todo by id and throws TodoNotFoundException if it is missing. Return it as a TodoResponse.

## Hint

findById gives an Optional: map it with the mapper, then orElseThrow with a supplier of the exception.

## Answer

```java
public TodoResponse findById(Long id) {
    return todoRepository.findById(id)
            .map(todoMapper::toResponse)
            .orElseThrow(() -> new TodoNotFoundException(id));
}
```

## Blanks

- `findById`
- `.map(todoMapper::toResponse)`
- `orElseThrow`
- `new TodoNotFoundException(id)`
