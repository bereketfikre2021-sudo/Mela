/**
 * BusinessAvatar
 *
 * Shows the business avatar image if set, otherwise falls back to
 * the business type icon on a coloured background.
 *
 * Uses onError + naturalWidth check to handle both 404s and cases
 * where the server returns an HTML error page instead of a real image.
 */
import { useState } from 'react'
import { getBusinessConfig, getEffectiveType } from '../modules/auth/businessConfig'
import type { Business } from '../modules/auth/types'

interface BusinessAvatarProps {
  business: Pick<Business, 'name' | 'type' | 'subtype' | 'avatar_url'>
  size?: 'sm' | 'md' | 'lg' | 'xl'
  className?: string
}

const SIZE_MAP = {
  sm: { outer: 'h-8 w-8',   icon: 'h-4 w-4'  },
  md: { outer: 'h-10 w-10', icon: 'h-5 w-5'  },
  lg: { outer: 'h-14 w-14', icon: 'h-7 w-7'  },
  xl: { outer: 'h-20 w-20', icon: 'h-9 w-9'  },
}

export function BusinessAvatar({ business, size = 'md', className = '' }: BusinessAvatarProps) {
  const config  = getBusinessConfig(getEffectiveType(business.type, business.subtype))
  const s       = SIZE_MAP[size]
  const Icon    = config.icon
  const [failed, setFailed] = useState(false)

  const base      = `${s.outer} shrink-0 overflow-hidden rounded-xl ${className}`
  const showImage = !!business.avatar_url && !failed

  if (showImage) {
    return (
      <div className={`${base} bg-border`}>
        <img
          src={business.avatar_url!}
          alt={business.name}
          className="h-full w-full object-cover"
          onError={() => setFailed(true)}
          onLoad={e => {
            // Supabase sometimes returns a 1×1 transparent pixel or 0-size image
            // when the bucket/object doesn't exist — treat that as a failure too
            const img = e.currentTarget
            if (img.naturalWidth < 2) setFailed(true)
          }}
        />
      </div>
    )
  }

  return (
    <div className={`${base} flex items-center justify-center bg-primary text-white`}>
      <Icon className={s.icon} aria-hidden="true" />
    </div>
  )
}
