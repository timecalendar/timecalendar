# AccountState


## Properties

Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**status** | **string** | &#x60;none&#x60;: this person never started an account. &#x60;closed&#x60;: it was deleted, and its login is about to be. | [default to undefined]
**account** | [**AccountSummary**](AccountSummary.md) | Null unless &#x60;status&#x60; is &#x60;open&#x60;. | [default to undefined]

## Example

```typescript
import { AccountState } from './api';

const instance: AccountState = {
    status,
    account,
};
```

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)
