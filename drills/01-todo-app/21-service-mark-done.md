---
id: todo-21-service-mark-done
title: "Service: mark done"
track: 01-todo-app
order: 21
---

## Task

Add markDone to TodoService: load the todo or throw TodoNotFoundException, set it to done, and return the response, all in one transaction.

## Hint

@Transactional, findById with orElseThrow, and the done setter.

## Answer

```java
@Transactional
public TodoResponse markDone(Long id) {
    Todo todo = todoRepository.findById(id)
            .orElseThrow(() -> new TodoNotFoundException(id));
    todo.setDone(true);
    return todoMapper.toResponse(todo);
}
```

## Blanks

- `@Transactional`
- `TodoNotFoundException`
- `todo.setDone(true)`
