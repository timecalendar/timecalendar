# NotificationSubscriptionCreate


## Properties

Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**frequency** | **string** |  | [default to undefined]
**nbDaysAhead** | **number** |  | [default to undefined]
**isActive** | **boolean** |  | [default to undefined]
**calendarIds** | **Array&lt;string&gt;** |  | [default to undefined]
**fcmToken** | **string** |  | [default to undefined]
**locale** | **string** | Language used for notification texts. Defaults to &#x60;fr&#x60;. | [optional] [default to undefined]
**timezone** | **string** | IANA timezone used to render event times. Defaults to &#x60;Europe/Paris&#x60;. | [optional] [default to undefined]
**refreshesInBackground** | **boolean** | The app can refresh the timetable when a message starts it in the background. Defaults to &#x60;false&#x60;. | [optional] [default to undefined]
**clientGeneration** | **number** | Monotonic client intent generation used as an ordering fence so a delayed or timed-out PUT cannot recreate a subscription after a newer unsubscribe. | [optional] [default to undefined]

## Example

```typescript
import { NotificationSubscriptionCreate } from './api';

const instance: NotificationSubscriptionCreate = {
    frequency,
    nbDaysAhead,
    isActive,
    calendarIds,
    fcmToken,
    locale,
    timezone,
    refreshesInBackground,
    clientGeneration,
};
```

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)
