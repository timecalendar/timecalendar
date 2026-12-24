# NotificationSubscriptionUnsubscribe


## Properties

Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**fcmToken** | **string** |  | [default to undefined]
**clientGeneration** | **number** | Monotonic client intent generation paired with PUT so an older in-flight registration cannot resurrect a subscription after revocation. | [optional] [default to undefined]

## Example

```typescript
import { NotificationSubscriptionUnsubscribe } from './api';

const instance: NotificationSubscriptionUnsubscribe = {
    fcmToken,
    clientGeneration,
};
```

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)
