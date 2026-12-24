# SubjectFields


## Properties

Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**rawTitle** | **string** | The title the school gives. Up to 2,000 characters. | [optional] [default to undefined]
**title** | **string** | The name the student chose. | [optional] [default to undefined]
**color** | **string** |  | [optional] [default to undefined]
**emoji** | **string** |  | [optional] [default to undefined]
**note** | **string** |  | [optional] [default to undefined]
**exam** | **string** | Null: decided by the title, as without an account. | [optional] [default to undefined]
**hidden** | **boolean** |  | [optional] [default to undefined]

## Example

```typescript
import { SubjectFields } from './api';

const instance: SubjectFields = {
    rawTitle,
    title,
    color,
    emoji,
    note,
    exam,
    hidden,
};
```

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)
