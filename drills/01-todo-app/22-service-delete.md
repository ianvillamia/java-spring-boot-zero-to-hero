---
id: todo-22-service-delete
title: "Service: delete"
track: 01-todo-app
order: 22
---

## Task

Add delete to TodoService, in one transaction. Throw TodoNotFoundException if the id does not exist, otherwise delete the todo.

## Hint

existsById first (deleteById quietly ignores a missing id), then deleteById.

## Answer

```java
@Transactional
public void delete(Long id) {
    if (!todoRepository.existsById(id)) {
        throw new TodoNotFoundException(id);
    }
    todoRepository.deleteById(id);
}
```

## Blanks

- `existsById`
- `throw new TodoNotFoundException(id)`
- `deleteById`
