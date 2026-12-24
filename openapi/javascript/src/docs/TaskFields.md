# TaskFields


## Properties

Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**owner** | [**TaskFieldsOwner**](TaskFieldsOwner.md) |  | [optional] [default to undefined]
**text** | **string** |  | [optional] [default to undefined]
**done** | **boolean** |  | [optional] [default to undefined]
**position** | **string** | Its place among the tasks of the same owner, compared byte by byte, then by record id. | [optional] [default to undefined]

## Example

```typescript
import { TaskFields } from './api';

const instance: TaskFields = {
    owner,
    text,
    done,
    position,
};
```

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)
