import React, { useState, useEffect } from 'react';
import { Table } from '../../../shared/components/Table/Table';
import { Badge } from '../../../shared/components/Badge/Badge';
import { formatDate } from '../../../shared/utils/formatters';
import { apiClient } from '../../../shared/services/apiClient';

export const MemberAttendanceHistoryScreen = () => {
  const [checkIns, setCheckIns] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;
    const fetchMyAttendance = async () => {
      try {
        setIsLoading(true);
        const res = await apiClient.get('/attendance/me');
        const data = res.data?.data || res.data || res;
        if (isMounted && Array.isArray(data)) {
          setCheckIns(data);
        }
      } catch (err) {
        console.warn('Failed to fetch member attendance:', err.message);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };
    fetchMyAttendance();
    return () => {
      isMounted = false;
    };
  }, []);

  const columns = [
    {
      header: 'Date',
      key: 'date',
      render: (r) => <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{formatDate(r.date)}</span>
    },
    {
      header: 'Check-in Time',
      key: 'time',
      render: (r) => <span style={{ color: 'var(--text-secondary)' }}>{r.time || '—'}</span>
    },
    {
      header: 'Check-out Time',
      key: 'checkOutTime',
      render: (r) => <span style={{ color: 'var(--text-secondary)' }}>{r.checkOutTime || 'In session'}</span>
    },
    {
      header: 'Workout Focus',
      key: 'session',
      render: (r) => <span style={{ color: 'var(--brand-primary)', fontWeight: 500 }}>{r.session || 'Gym Workout'}</span>
    },
    {
      header: 'Attendance Status',
      key: 'status',
      render: (r) => <Badge status={r.status === 'IN_GYM' ? 'active' : 'info'}>{r.status === 'IN_GYM' ? 'In Gym' : 'Completed'}</Badge>
    }
  ];

  return (
    <div className="animate-fade-in">
      <div style={{ marginBottom: 28 }}>
        <h1 style={{ fontSize: 'clamp(1.45rem, 3vw, 1.85rem)', marginBottom: 4, color: 'var(--text-primary)' }}>My Attendance History</h1>
        <p style={{ color: 'var(--text-secondary)' }}>
          Review all your gym check-ins, monthly visit records, and workout consistency
        </p>
      </div>

      <Table
        columns={columns}
        data={checkIns}
        emptyMessage={
          isLoading
            ? 'Loading your attendance logs...'
            : 'No attendance check-ins recorded yet. Check in at the gym reception desk to start tracking your visits.'
        }
      />
    </div>
  );
};

export default MemberAttendanceHistoryScreen;
