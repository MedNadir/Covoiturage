import { useState, useEffect } from "react";
import { Star, MessageSquare, Calendar, User } from "lucide-react";
import { Card } from "./ui/card";
import { safeStorage } from "../lib/safeStorage";

interface Rating {
  id: string;
  rideId: string;
  userName: string;
  userType: "driver" | "passenger";
  rating: number;
  comment: string;
  date: string;
  reviewerName: string;
}

interface UserRatingsProps {
  userId?: string;
  userName?: string;
}

export function UserRatings({ userId, userName }: UserRatingsProps) {
  const [ratings, setRatings] = useState<Rating[]>([]);
  const [averageRating, setAverageRating] = useState(0);

  useEffect(() => {
    // Load ratings from localStorage
    const allRatings = JSON.parse(safeStorage.getItem("ratings") || "[]");
    
    // Filter ratings for this user
    const userRatings = userName 
      ? allRatings.filter((r: Rating) => r.userName === userName)
      : allRatings;
    
    setRatings(userRatings);

    // Calculate average rating
    if (userRatings.length > 0) {
      const sum = userRatings.reduce((acc: number, r: Rating) => acc + r.rating, 0);
      setAverageRating(sum / userRatings.length);
    }
  }, [userId, userName]);

  const renderStars = (rating: number) => {
    return (
      <div className="flex items-center gap-1">
        {[1, 2, 3, 4, 5].map((star) => (
          <Star
            key={star}
            className={`w-4 h-4 ${
              star <= rating
                ? "fill-yellow-400 text-yellow-400"
                : "text-gray-300 dark:text-gray-600"
            }`}
          />
        ))}
      </div>
    );
  };

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleDateString("fr-CA", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  };

  if (ratings.length === 0) {
    return (
      <Card className="p-8 text-center">
        <Star className="w-12 h-12 text-gray-400 mx-auto mb-4" />
        <p className="text-muted-foreground">Aucune évaluation pour le moment</p>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Average Rating Summary */}
      <Card className="p-6 bg-gradient-to-br from-yellow-50 to-orange-50 dark:from-yellow-950/20 dark:to-orange-950/20 border-yellow-200 dark:border-yellow-800">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-semibold text-foreground mb-2">
              Note moyenne
            </h3>
            <div className="flex items-center gap-3">
              <span className="text-4xl font-bold text-foreground">
                {averageRating.toFixed(1)}
              </span>
              {renderStars(Math.round(averageRating))}
            </div>
            <p className="text-sm text-muted-foreground mt-2">
              Basé sur {ratings.length} évaluation{ratings.length > 1 ? "s" : ""}
            </p>
          </div>
          <div className="w-20 h-20 bg-yellow-100 dark:bg-yellow-950/30 rounded-full flex items-center justify-center">
            <Star className="w-10 h-10 text-yellow-600 fill-yellow-600" />
          </div>
        </div>
      </Card>

      {/* Individual Ratings */}
      <div className="space-y-4">
        <h3 className="text-lg font-semibold text-foreground">
          Commentaires et évaluations
        </h3>
        
        {ratings.map((rating) => (
          <Card key={rating.id} className="p-6">
            <div className="flex items-start justify-between mb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-green-100 dark:bg-green-950/30 rounded-full flex items-center justify-center">
                  <User className="w-5 h-5 text-green-600" />
                </div>
                <div>
                  <p className="font-semibold text-foreground">
                    {rating.reviewerName}
                  </p>
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Calendar className="w-3 h-3" />
                    {formatDate(rating.date)}
                  </div>
                </div>
              </div>
              {renderStars(rating.rating)}
            </div>

            {rating.comment && (
              <div className="bg-gray-50 dark:bg-gray-900/50 rounded-lg p-4">
                <div className="flex items-start gap-2">
                  <MessageSquare className="w-4 h-4 text-muted-foreground mt-0.5 flex-shrink-0" />
                  <p className="text-sm text-foreground">{rating.comment}</p>
                </div>
              </div>
            )}

            <div className="mt-4 pt-4 border-t border-gray-200 dark:border-gray-800">
              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground px-3 py-1 bg-gray-100 dark:bg-gray-800 rounded-full">
                {rating.userType === "driver" ? "Évaluation conducteur" : "Évaluation passager"}
              </span>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
