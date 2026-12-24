# ClassMarkFields


## Properties

Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**_class** | [**ClassCopy**](ClassCopy.md) | Set once. Absent for an old mark known by its id only. | [optional] [default to undefined]
**hidden** | **boolean** |  | [optional] [default to undefined]
**exam** | **string** | Null: decided by the title, as without an account. | [optional] [default to undefined]

## Example

```typescript
import { ClassMarkFields } from './api';

const instance: ClassMarkFields = {
    _class,
    hidden,
    exam,
};
```

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)
