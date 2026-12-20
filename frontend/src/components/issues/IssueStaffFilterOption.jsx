import { StaffAvatar } from '../common/StaffAvatar.jsx';

export function IssueStaffFilterOption({ label, person, searchText }) {
  if (!person) return <span>{label}</span>;
  return <>
    <i className="issue-filter-staff-avatar" aria-hidden="true"><StaffAvatar person={person} /></i>
    <span className="issue-filter-staff-copy"><span>{label}</span><small>{searchText}</small></span>
  </>;
}
