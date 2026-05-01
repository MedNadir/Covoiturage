import { cn } from './ui/utils';

interface UserAvatarProps {
  image?: string | null;
  name?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const sizeClasses = {
  sm: 'w-8 h-8 text-xs',
  md: 'w-10 h-10 text-sm',
  lg: 'w-12 h-12 text-base',
  xl: 'w-16 h-16 text-lg',
};

const letterGradients = [
  'from-blue-500 to-cyan-500',
  'from-emerald-500 to-lime-500',
  'from-fuchsia-500 to-pink-500',
  'from-orange-500 to-amber-500',
  'from-violet-500 to-indigo-500',
  'from-rose-500 to-red-500',
  'from-teal-500 to-sky-500',
  'from-yellow-500 to-orange-500',
];

function getGradientForName(name: string): string {
  const firstLetter = name.trim().charAt(0).toLowerCase();
  if (!firstLetter) return letterGradients[0];
  const code = firstLetter.charCodeAt(0);
  const index = Number.isFinite(code) ? Math.abs(code - 97) % letterGradients.length : 0;
  return letterGradients[index];
}

export function UserAvatar({
  image,
  name = 'User',
  size = 'md',
  className,
}: UserAvatarProps) {
  const ignoreRemoteInitialsImage =
    typeof image === 'string' &&
    image.includes('ui-avatars.com');

  if (image && !ignoreRemoteInitialsImage) {
    return (
      <img
        src={image}
        alt={name}
        className={cn(
          'rounded-full object-cover border border-gray-200 dark:border-gray-700',
          sizeClasses[size],
          className
        )}
      />
    );
  }

  // Fallback avatar with initials
  const initials = name
    .split(' ')
    .map((part) => part[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);
  const gradientClassName = getGradientForName(name);

  return (
    <div
      className={cn(
        'rounded-full flex items-center justify-center font-medium bg-gradient-to-br text-white',
        gradientClassName,
        sizeClasses[size],
        className
      )}
    >
      {initials}
    </div>
  );
}

