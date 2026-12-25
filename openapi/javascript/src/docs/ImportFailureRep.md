# ImportFailureRep


## Properties

Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**statusCode** | **number** |  | [default to undefined]
**message** | [**ImportFailureRepMessage**](ImportFailureRepMessage.md) |  | [default to undefined]
**error** | **string** |  | [optional] [default to undefined]
**importFailure** | [**ImportFailure**](ImportFailure.md) | Missing when the request itself is not valid. | [optional] [default to undefined]

## Example

```typescript
import { ImportFailureRep } from './api';

const instance: ImportFailureRep = {
    statusCode,
    message,
    error,
    importFailure,
};
```

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)
