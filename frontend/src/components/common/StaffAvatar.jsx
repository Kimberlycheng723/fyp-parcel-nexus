import { useState } from 'react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useProfilePhoto } from '../../hooks/useProfilePhoto.js';
import { handlerInitials } from '../../utils/adminDisputes.js';

export function StaffAvatar({ person }) {
  const { user, token, staffPhotoVersions } = useAuth();
  const own = person?.user_id === user?.user_id;
  const version = Object.hasOwn(staffPhotoVersions || {}, person?.user_id) ? staffPhotoVersions[person.user_id]
    : own ? user.profile_photo_updated_at : person?.profile_photo_updated_at;
  const allowed = ['ADMIN', 'GUARD'].includes(user?.role) && ['ADMIN', 'GUARD'].includes(person?.role) && person?.user_id;
  const path = allowed && version !== null ? own ? '/profile/photo' : `/profile/staff/${encodeURIComponent(person.user_id)}/photo` : null;
  const url = useProfilePhoto(path, version, token);
  const [failed, setFailed] = useState('');
  return <span className="shared-staff-avatar" aria-hidden="true">{url && failed !== url ? <img src={url} alt="" onError={() => setFailed(url)} /> : handlerInitials(person?.name || [person?.first_name, person?.last_name].filter(Boolean).join(' '))}</span>;
}
