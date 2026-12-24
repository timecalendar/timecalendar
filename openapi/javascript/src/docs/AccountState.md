# AccountState


## Properties

Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**status** | **string** | &#x60;none&#x60;: this person never started an account. &#x60;closed&#x60;: it was deleted, and its login is about to be. | [default to undefined]
**account** | [**AccountSummary**](AccountSummary.md) | Null unless &#x60;status&#x60; is &#x60;open&#x60;. | [default to undefined]
**person** | **string** | The person of the token, as an opaque text. Not kept on a device after joining. | [default to undefined]

## Example

```typescript
import { AccountState } from './api';

const instance: AccountState = {
    status,
    account,
    person,
};
```

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)
