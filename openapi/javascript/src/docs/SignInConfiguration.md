# SignInConfiguration


## Properties

Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**offered** | **boolean** | For the platform named by the request. False hides the account from a person who is signed out. | [default to undefined]
**minimumVersion** | **string** | The first version of the phone app that may offer sign-in. Null: no limit. | [default to undefined]

## Example

```typescript
import { SignInConfiguration } from './api';

const instance: SignInConfiguration = {
    offered,
    minimumVersion,
};
```

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)
