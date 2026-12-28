"use client";

import Link from "next/link";
import { cn } from "@foodo/ui";
import { messageBtn } from "@/app/_components/message-page";
import { useRestaurant } from "./restaurant-context";

export function RestaurantHomeLink() {
  const { restaurant } = useRestaurant();
  return (
    <Link href={`/${restaurant.slug}`} className={cn(messageBtn, "!bg-primary !text-white hover:opacity-90")}>
      See the menu
    </Link>
  );
}
