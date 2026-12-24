package com.nawaraltibi.roznama;

import android.content.Context;
import androidx.annotation.NonNull;
import androidx.work.BackoffPolicy;
import androidx.work.Constraints;
import androidx.work.ExistingWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import java.util.concurrent.TimeUnit;

/** Sends the copy of the calendar to the account once there is a connection. */
public class CalendarWorker extends Worker {

    public CalendarWorker(@NonNull Context c, @NonNull WorkerParameters p) {
        super(c, p);
    }

    static void send(Context c) {
        WorkManager.getInstance(c).enqueueUniqueWork("calendar-send", ExistingWorkPolicy.REPLACE, new OneTimeWorkRequest.Builder(CalendarWorker.class)
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
            .setConstraints(new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()).build());
    }

    @NonNull
    @Override
    public Result doWork() {
        try {
            CalendarFeed.send(getApplicationContext());
            return Result.success();
        } catch (Exception e) {
            return getRunAttemptCount() < 6 ? Result.retry() : Result.failure(); // the quarter-hour round picks it up
        }
    }
}
