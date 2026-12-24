package com.nawaraltibi.roznama;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.provider.CalendarContract;

/**
 * Wakes the closed app when the phone's calendar changes. Android's own job, not WorkManager: that one takes an app
 * swiped away for one that was forced to stop, starts its list over, and the change that woke it is lost.
 */
public class CalendarWatch extends JobService {

    private static final int JOB = 1_400_000_001; // far from the numbers WorkManager gives out

    /** Does nothing when it is watching already. A restart of the phone ends it; Reminders and RefreshWorker set it again. */
    static void start(Context c) {
        if (CalendarFeed.on(c) && c.getSystemService(JobScheduler.class).getPendingJob(JOB) == null) again(c);
    }

    private static void again(Context c) {
        c.getSystemService(JobScheduler.class).schedule(new JobInfo.Builder(JOB, new ComponentName(c, CalendarWatch.class))
            .addTriggerContentUri(new JobInfo.TriggerContentUri(CalendarContract.CONTENT_URI, JobInfo.TriggerContentUri.FLAG_NOTIFY_FOR_DESCENDANTS))
            .setTriggerContentUpdateDelay(3000) // a sync touches it many times in a row
            .setTriggerContentMaxDelay(30_000)
            .build());
    }

    /** Reminders move with their events at once; the account gets the new copy when there is a connection. */
    static void changed(Context c) {
        try {
            Reminders.follow(c, CalendarFeed.read(c));
        } catch (Exception e) {
            // the calendar did not answer; the next change or the next round reads it again
        }
        CalendarWorker.send(c);
    }

    @Override
    public boolean onStartJob(JobParameters job) {
        new Thread(() -> {
            if (!CalendarFeed.on(this)) {
                jobFinished(job, false);
                return;
            }
            changed(this);
            again(this); // in place of jobFinished: what changed meanwhile goes to the next one
        }).start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters job) {
        return true;
    }
}
