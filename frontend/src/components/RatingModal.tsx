import { useState } from "react";
import { X, Star } from "lucide-react";
import { Button } from "./ui/button";
import { toast } from "sonner";
import { safeStorage } from "../lib/safeStorage";
import { useAuth } from "../contexts/AuthContext";

interface RatingModalProps {
  isOpen: boolean;
  onClose: () => void;
  rideId: string;
  userName: string;
  userType: "driver" | "passenger";
}

export function RatingModal({
  isOpen,
  onClose,
  rideId,
  userName,
  userType,
}: RatingModalProps) {
  const { user } = useAuth();
  const [rating, setRating] = useState(0);
  const [hoveredRating, setHoveredRating] = useState(0);
  const [comment, setComment] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async () => {
    if (rating === 0) {
      toast.error("Veuillez selectionner une note");
      return;
    }

    setIsSubmitting(true);

    setTimeout(() => {
      const ratings = JSON.parse(safeStorage.getItem("ratings") || "[]");
      const reviewerName = user?.name?.trim() || user?.email || "Utilisateur actuel";
      const existingIndex = ratings.findIndex(
        (item: any) =>
          item.rideId === rideId &&
          item.userName === userName &&
          item.userType === userType &&
          item.reviewerName === reviewerName,
      );

      const newRating = {
        id: existingIndex >= 0 ? ratings[existingIndex].id : Date.now().toString(),
        rideId,
        userName,
        userType,
        rating,
        comment,
        date: new Date().toISOString(),
        reviewerName,
      };

      if (existingIndex >= 0) {
        ratings[existingIndex] = newRating;
      } else {
        ratings.push(newRating);
      }
      safeStorage.setItem("ratings", JSON.stringify(ratings));

      toast.success(
        existingIndex >= 0
          ? "Evaluation mise a jour avec succes!"
          : "Evaluation envoyee avec succes!",
      );
      setIsSubmitting(false);
      onClose();
      setRating(0);
      setComment("");
    }, 500);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl dark:bg-gray-900">
        <div className="mb-6 flex items-center justify-between">
          <h2 className="text-2xl font-bold text-foreground">
            Evaluer {userType === "driver" ? "le conducteur" : "le passager"}
          </h2>
          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full transition-colors hover:bg-gray-100 dark:hover:bg-gray-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mb-6 rounded-lg bg-green-50 p-4 dark:bg-green-950/20">
          <p className="mb-1 text-sm text-muted-foreground">
            {userType === "driver" ? "Conducteur" : "Passager"}
          </p>
          <p className="font-semibold text-foreground">{userName}</p>
        </div>

        <div className="mb-6">
          <label className="mb-3 block text-sm font-medium text-foreground">Votre note</label>
          <div className="flex items-center gap-2">
            {[1, 2, 3, 4, 5].map((star) => (
              <button
                key={star}
                type="button"
                onClick={() => setRating(star)}
                onMouseEnter={() => setHoveredRating(star)}
                onMouseLeave={() => setHoveredRating(0)}
                className="transition-transform hover:scale-110"
              >
                <Star
                  className={`h-10 w-10 ${
                    star <= (hoveredRating || rating)
                      ? "fill-yellow-400 text-yellow-400"
                      : "text-gray-300 dark:text-gray-600"
                  }`}
                />
              </button>
            ))}
          </div>
        </div>

        <div className="mb-6">
          <label className="mb-2 block text-sm font-medium text-foreground">
            Commentaire (optionnel)
          </label>
          <textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Partagez votre experience..."
            rows={4}
            className="w-full resize-none rounded-lg border border-gray-300 bg-white px-4 py-3 text-foreground placeholder:text-muted-foreground focus:border-transparent focus:ring-2 focus:ring-green-500 dark:border-gray-700 dark:bg-gray-800"
            maxLength={500}
          />
          <p className="mt-1 text-right text-xs text-muted-foreground">{comment.length}/500</p>
        </div>

        <div className="flex gap-3">
          <Button onClick={onClose} variant="outline" className="flex-1" disabled={isSubmitting}>
            Annuler
          </Button>
          <Button
            onClick={handleSubmit}
            className="flex-1 bg-green-600 text-white hover:bg-green-700"
            disabled={isSubmitting || rating === 0}
          >
            {isSubmitting ? "Envoi..." : "Envoyer"}
          </Button>
        </div>
      </div>
    </div>
  );
}

