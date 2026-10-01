import { lessonOrder, type CourseBundle } from '@app/content-schema';
import { Text, View } from 'react-native';

import course from '../../../../generated/content/course.json';

export default function Home() {
  const lessons = lessonOrder(course as unknown as CourseBundle);
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      <Text>{`${lessons.length} שיעורים`}</Text>
    </View>
  );
}
