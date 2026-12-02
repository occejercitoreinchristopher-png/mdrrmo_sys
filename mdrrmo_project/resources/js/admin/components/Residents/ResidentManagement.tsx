import UserManagement from '@/admin/components/Users/UserManagement';
import UserTable from '@/admin/components/Users/UserTable';
import UserModal from '@/admin/components/Users/UserModal';
import UserCard from '@/admin/components/Users/UserCard';

export { UserTable as ResidentTable, UserModal as ResidentModal, UserCard as ResidentCard };

export default function ResidentManagement({ users = [], pagination = undefined }: { users?: any[]; pagination?: any }) {
    return (
        <div className="space-y-6">
            <UserManagement
                users={users}
                pagination={pagination || undefined}
                roleFilter="resident"
                category="Community Resident Registry"
                title="Resident Management"
                subtitle="Manage registered resident accounts, contact information, barangay records, and account access status."
                canCreate={false}
            />
        </div>
    );
}
