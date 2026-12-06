package app.secondbrain.notes;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.widget.RemoteViews;

public class QuickNoteWidgetProvider extends AppWidgetProvider {

    private static PendingIntent openTabIntent(Context context, String tab, int requestCode) {
        Intent intent = new Intent(
            Intent.ACTION_VIEW,
            Uri.parse("app.secondbrain.notes://open?tab=" + tab),
            context,
            MainActivity.class
        );
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(
            context,
            requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] widgetIds) {
        for (int widgetId : widgetIds) {
            RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_quick_note);
            views.setOnClickPendingIntent(R.id.widget_btn_note, openTabIntent(context, "entry", 101));
            views.setOnClickPendingIntent(R.id.widget_btn_task, openTabIntent(context, "task", 102));
            manager.updateAppWidget(widgetId, views);
        }
    }
}
