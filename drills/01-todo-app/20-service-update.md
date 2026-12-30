---
id: todo-20-service-update
title: "Service: update with @Transactional"
track: 01-todo-app
order: 20
---

## Task

Add update to TodoService: load the todo or throw TodoNotFoundException, copy the request onto it, and return the response. Run it in one transaction so the change is saved without calling save.

## Hint

@Transactional on the method, findById with orElseThrow, the mapper's update, and dirty checking does the rest.

## Answer

```java
@Transactional
public TodoResponse update(Long id, UpdateTodoRequest request) {
    Todo todo = todoRepository.findById(id)
            .orElseThrow(() -> new TodoNotFoundException(id));
    todoMapper.update(request, todo);
    return todoMapper.toResponse(todo);
}
```

## Blanks

- `@Transactional`
- `orElseThrow`
- `todoMapper.update(request, todo)`
