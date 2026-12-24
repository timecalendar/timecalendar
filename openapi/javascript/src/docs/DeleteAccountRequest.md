# DeleteAccountRequest


## Properties

Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**account** | **string** | The account this device holds. When it is not the one of the token, the answer is &#x60;OTHER_ACCOUNT&#x60; and nothing is read. | [default to undefined]
**appleConfirmation** | **string** | The access token of a second sign-in with Apple, made just before. It lets the server withdraw the access given at Apple. Null when the person never used Apple. | [default to undefined]

## Example

```typescript
import { DeleteAccountRequest } from './api';

const instance: DeleteAccountRequest = {
    account,
    appleConfirmation,
};
```

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)
