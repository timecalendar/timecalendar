# AccountError


## Properties

Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**statusCode** | **number** |  | [default to undefined]
**code** | **string** | The only field a device reads. A code it does not know means \&quot;try later\&quot;. Known today: INVALID_REQUEST, UNAUTHENTICATED, ACCOUNT_NOT_STARTED, OTHER_ACCOUNT, OTHER_PERSON, ACCOUNT_DELETED, TOO_LARGE, UPDATE_REQUIRED, TOO_MANY_REQUESTS, SYNC_PAUSED, NEW_ACCOUNTS_PAUSED, NOT_OFFERED. | [default to undefined]
**message** | **string** | For a developer, in English. | [default to undefined]

## Example

```typescript
import { AccountError } from './api';

const instance: AccountError = {
    statusCode,
    code,
    message,
};
```

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)
