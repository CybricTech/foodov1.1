import { MessagePage } from "@/app/_components/message-page";
import { RestaurantHomeLink } from "@/components/storefront/restaurant-home-link";

/** A payment link that doesn't exist: the restaurant is real, the link isn't. */
export default function StorefrontNotFound() {
  return (
    <MessagePage
      logo={false}
      title="This link doesn’t work"
      text="It may have been copied without the last part. Ask the restaurant to send it again, or order from their menu."
    >
      <RestaurantHomeLink />
    </MessagePage>
  );
}
