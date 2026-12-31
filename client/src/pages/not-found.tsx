import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Dumbbell } from "lucide-react";

export default function NotFound() {
  return (
    <div className="min-h-[60vh] flex items-center justify-center p-6">
      <div className="text-center max-w-sm">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10">
          <Dumbbell className="h-7 w-7 text-primary" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight">Page not found</h1>
        <p className="text-sm text-muted-foreground mt-2">
          This page does not exist, or your account does not have access to it.
        </p>
        <Button asChild className="mt-6">
          <Link href="/">Go to dashboard</Link>
        </Button>
      </div>
    </div>
  );
}
